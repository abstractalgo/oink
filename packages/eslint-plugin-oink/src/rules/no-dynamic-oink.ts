import type { Rule } from 'eslint';

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow dynamic values in oink() calls',
      recommended: true,
    },
    messages: {
      noDynamicOink:
        'oink() must be called with a static string literal or template literal without expressions. Dynamic values cannot be resolved at compile time.',
      noExpressions:
        'Template literals in oink() cannot contain expressions. Use a plain string instead.',
      noArgument: 'oink() must be called with exactly one string argument.',
    },
    schema: [],
  },

  create(context) {
    return {
      CallExpression(node) {
        // Check if this is a call to `oink`
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'oink') {
          return;
        }

        // Must have exactly one argument
        if (node.arguments.length !== 1) {
          context.report({
            node,
            messageId: 'noArgument',
          });
          return;
        }

        const arg = node.arguments[0];

        // Check for spread elements
        if (arg.type === 'SpreadElement') {
          context.report({
            node: arg,
            messageId: 'noDynamicOink',
          });
          return;
        }

        // Allow string literals
        if (arg.type === 'Literal' && typeof arg.value === 'string') {
          return;
        }

        // Allow template literals without expressions
        if (arg.type === 'TemplateLiteral') {
          if (arg.expressions.length > 0) {
            context.report({
              node: arg,
              messageId: 'noExpressions',
            });
          }
          return;
        }

        // Everything else is not allowed
        context.report({
          node: arg,
          messageId: 'noDynamicOink',
        });
      },
    };
  },
};

export default rule;
