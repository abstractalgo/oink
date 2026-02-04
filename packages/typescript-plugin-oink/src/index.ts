import type tslib from "typescript/lib/tsserverlibrary";

type ts = typeof tslib;

interface OinkzBinding {
  variableName: string;
  classNames: string[];
  templateStart: number;
  templateEnd: number;
}

function init(modules: { typescript: ts }): tslib.server.PluginModule {
  const ts = modules.typescript;

  function create(info: tslib.server.PluginCreateInfo): tslib.LanguageService {
    const logger = (msg: string) => {
      info.project.projectService.logger.info(`[oink-plugin] ${msg}`);
    };

    logger("Plugin initialized");

    const proxy: tslib.LanguageService = Object.create(null);
    for (const k of Object.keys(info.languageService) as Array<
      keyof tslib.LanguageService
    >) {
      const x = info.languageService[k];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (proxy as any)[k] = (...args: unknown[]) => (x as Function).apply(info.languageService, args);
    }

    // Parse oinkz bindings from a source file
    function getOinkzBindings(sourceFile: tslib.SourceFile): OinkzBinding[] {
      const bindings: OinkzBinding[] = [];

      function visit(node: tslib.Node) {
        // Look for: const x = oinkz`...`
        if (
          ts.isVariableDeclaration(node) &&
          node.initializer &&
          ts.isTaggedTemplateExpression(node.initializer)
        ) {
          const tagged = node.initializer;
          const tag = tagged.tag;

          // Check if tag is "oinkz"
          if (ts.isIdentifier(tag) && tag.text === "oinkz") {
            const template = tagged.template;
            let cssContent = "";

            if (ts.isNoSubstitutionTemplateLiteral(template)) {
              cssContent = template.text;
            } else if (ts.isTemplateExpression(template)) {
              // Has interpolations - just get the head for now
              cssContent = template.head.text;
              for (const span of template.templateSpans) {
                cssContent += span.literal.text;
              }
            }

            // Extract class names from CSS
            const classNames = extractClassNames(cssContent);

            if (ts.isIdentifier(node.name)) {
              bindings.push({
                variableName: node.name.text,
                classNames,
                templateStart: template.getStart(),
                templateEnd: template.getEnd(),
              });
            }
          }
        }

        ts.forEachChild(node, visit);
      }

      visit(sourceFile);
      return bindings;
    }

    function extractClassNames(css: string): string[] {
      const classNames: string[] = [];
      const seen = new Set<string>();

      // Split by { to get selectors, then check for simple class selectors
      // This mimics the Vite plugin behavior which only exports top-level simple class selectors
      const parts = css.split("{");

      for (const part of parts) {
        // Get the selector (last line before the {)
        const lines = part.trim().split(/\n|;|\}/);
        const selector = lines[lines.length - 1].trim();

        // Check if it's a simple class selector: .className (nothing else)
        const match = selector.match(/^\.([a-zA-Z_][a-zA-Z0-9_-]*)$/);
        if (match) {
          const name = match[1];
          if (!seen.has(name)) {
            seen.add(name);
            classNames.push(name);
          }
        }
      }

      return classNames;
    }

    // Find which oinkz variable is being accessed at a position
    function findOinkzAccessAtPosition(
      sourceFile: tslib.SourceFile,
      position: number,
      bindings: OinkzBinding[]
    ): { binding: OinkzBinding; accessedProperty?: string } | undefined {
      function visit(node: tslib.Node): { binding: OinkzBinding; accessedProperty?: string } | undefined {
        // Check if position is within this node
        if (position < node.getStart() || position > node.getEnd()) {
          return undefined;
        }

        // Look for property access: x.foo
        if (ts.isPropertyAccessExpression(node)) {
          const obj = node.expression;
          if (ts.isIdentifier(obj)) {
            const binding = bindings.find((b) => b.variableName === obj.text);
            if (binding) {
              return {
                binding,
                accessedProperty: node.name.text,
              };
            }
          }
        }

        // Look for identifier that might be an oinkz variable
        if (ts.isIdentifier(node)) {
          const binding = bindings.find((b) => b.variableName === node.text);
          if (binding) {
            return { binding };
          }
        }

        // Recurse
        let result: { binding: OinkzBinding; accessedProperty?: string } | undefined;
        ts.forEachChild(node, (child: tslib.Node) => {
          if (!result) {
            result = visit(child);
          }
        });
        return result;
      }

      return visit(sourceFile);
    }

    // Override getCompletionsAtPosition
    proxy.getCompletionsAtPosition = (
      fileName: string,
      position: number,
      options: tslib.GetCompletionsAtPositionOptions | undefined,
      formattingSettings: tslib.FormatCodeSettings | undefined
    ) => {
      const prior = info.languageService.getCompletionsAtPosition(
        fileName,
        position,
        options,
        formattingSettings
      );

      const program = info.languageService.getProgram();
      if (!program) return prior;

      const sourceFile = program.getSourceFile(fileName);
      if (!sourceFile) return prior;

      const bindings = getOinkzBindings(sourceFile);
      if (bindings.length === 0) return prior;

      // Check if we're typing after a dot on an oinkz variable
      const text = sourceFile.getFullText();

      // Find the dot before position
      let dotPos = position - 1;
      while (dotPos >= 0 && /\s/.test(text[dotPos])) {
        dotPos--;
      }

      if (text[dotPos] !== ".") return prior;

      // Find the identifier before the dot
      const identEnd = dotPos;
      let identStart = dotPos - 1;
      while (identStart >= 0 && /[a-zA-Z0-9_$]/.test(text[identStart])) {
        identStart--;
      }
      identStart++;

      const identName = text.slice(identStart, identEnd);
      const binding = bindings.find((b) => b.variableName === identName);

      if (!binding) return prior;

      // Add completions for class names - replace prior entries for this oinkz variable
      const oinkEntries: tslib.CompletionEntry[] = binding.classNames.map((name) => ({
        name,
        kind: ts.ScriptElementKind.memberVariableElement,
        kindModifiers: "",
        sortText: "0", // Sort before other completions
        insertText: name,
        labelDetails: {
          description: "oinkz class",
        },
      }));

      // Return only our entries, replacing the generic Record<string, string> completions
      return {
        isGlobalCompletion: false,
        isMemberCompletion: true,
        isNewIdentifierLocation: false,
        entries: oinkEntries,
      };
    };

    // Override getSemanticDiagnostics to report invalid class access
    proxy.getSemanticDiagnostics = (fileName: string) => {
      const prior = info.languageService.getSemanticDiagnostics(fileName);

      const program = info.languageService.getProgram();
      if (!program) return prior;

      const sourceFile = program.getSourceFile(fileName);
      if (!sourceFile) return prior;

      const bindings = getOinkzBindings(sourceFile);
      if (bindings.length === 0) return prior;

      const additionalDiagnostics: tslib.Diagnostic[] = [];

      function visit(node: tslib.Node) {
        // Look for property access on oinkz variables
        if (ts.isPropertyAccessExpression(node)) {
          const obj = node.expression;
          if (ts.isIdentifier(obj)) {
            const binding = bindings.find((b) => b.variableName === obj.text);
            if (binding) {
              const accessedName = node.name.text;
              if (!binding.classNames.includes(accessedName)) {
                additionalDiagnostics.push({
                  file: sourceFile,
                  start: node.name.getStart(),
                  length: node.name.getWidth(),
                  messageText: `Property '${accessedName}' does not exist. Available classes: ${binding.classNames.join(", ")}`,
                  category: ts.DiagnosticCategory.Error,
                  code: 9001, // Custom error code
                });
              }
            }
          }
        }

        ts.forEachChild(node, visit);
      }

      visit(sourceFile);

      return [...prior, ...additionalDiagnostics];
    };

    // Override getQuickInfoAtPosition to show class info
    proxy.getQuickInfoAtPosition = (fileName: string, position: number) => {
      const prior = info.languageService.getQuickInfoAtPosition(fileName, position);

      const program = info.languageService.getProgram();
      if (!program) return prior;

      const sourceFile = program.getSourceFile(fileName);
      if (!sourceFile) return prior;

      const bindings = getOinkzBindings(sourceFile);
      if (bindings.length === 0) return prior;

      const access = findOinkzAccessAtPosition(sourceFile, position, bindings);
      if (!access) return prior;

      const { binding, accessedProperty } = access;

      if (accessedProperty) {
        // Hovering over a property access
        const isValid = binding.classNames.includes(accessedProperty);
        return {
          kind: ts.ScriptElementKind.memberVariableElement,
          kindModifiers: "",
          textSpan: {
            start: position,
            length: accessedProperty.length,
          },
          displayParts: [
            { text: "(oinkz class) ", kind: "text" },
            { text: accessedProperty, kind: "propertyName" },
            { text: ": ", kind: "punctuation" },
            { text: "string", kind: "keyword" },
          ],
          documentation: isValid
            ? [{ text: `CSS class from ${binding.variableName}`, kind: "text" }]
            : [{ text: `⚠️ Class '${accessedProperty}' not defined in ${binding.variableName}`, kind: "text" }],
        };
      }

      return prior;
    };

    return proxy;
  }

  return { create };
}

export = init;
