import type { Rule } from "eslint";

const OINK_TAGS = ["oink", "oinkz"];

const rule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow template expressions in oink`` and oinkz`` tagged templates",
      recommended: true,
    },
    messages: {
      noExpressions:
        "{{tag}}`` cannot contain template expressions. Only static CSS strings are allowed.",
    },
    schema: [],
  },

  create(context) {
    return {
      TaggedTemplateExpression(node) {
        // Check if this is an oink`` or oinkz`` tagged template
        if (
          node.tag.type !== "Identifier" ||
          !OINK_TAGS.includes(node.tag.name)
        ) {
          return;
        }

        const tag = node.tag.name;

        // Check that the template literal has no expressions
        if (node.quasi.expressions.length > 0) {
          context.report({
            node: node.quasi,
            messageId: "noExpressions",
            data: { tag },
          });
        }
      },
    };
  },
};

export default rule;
