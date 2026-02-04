import type { Rule } from "eslint";

const OINK_FUNCTIONS = ["oink", "oinkz"];

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow dynamic values in oink() and oinkz() calls",
      recommended: true,
    },
    messages: {
      noDynamicOink:
        "{{fn}}() must be called with a static string literal or template literal without expressions. Dynamic values cannot be resolved at compile time.",
      noExpressions:
        "Template literals in {{fn}}() cannot contain expressions. Use a plain string instead.",
      noArgument: "{{fn}}() must be called with exactly one string argument.",
    },
    schema: [],
  },

  create(context) {
    return {
      CallExpression(node) {
        // Check if this is a call to `oink` or `oinkz`
        if (
          node.callee.type !== "Identifier" ||
          !OINK_FUNCTIONS.includes(node.callee.name)
        ) {
          return;
        }

        const fn = node.callee.name;

        // Must have exactly one argument
        if (node.arguments.length !== 1) {
          context.report({
            node,
            messageId: "noArgument",
            data: { fn },
          });
          return;
        }

        const arg = node.arguments[0];

        // Check for spread elements
        if (arg.type === "SpreadElement") {
          context.report({
            node: arg,
            messageId: "noDynamicOink",
            data: { fn },
          });
          return;
        }

        // Allow string literals
        if (arg.type === "Literal" && typeof arg.value === "string") {
          return;
        }

        // Allow template literals without expressions
        if (arg.type === "TemplateLiteral") {
          if (arg.expressions.length > 0) {
            context.report({
              node: arg,
              messageId: "noExpressions",
              data: { fn },
            });
          }
          return;
        }

        // Everything else is not allowed
        context.report({
          node: arg,
          messageId: "noDynamicOink",
          data: { fn },
        });
      },
    };
  },
};

export default rule;
