import { defineRule } from "@oxlint/plugins";
import type { ESTree, SourceCode } from "@oxlint/plugins";

import { resolveIdentifier } from "../shared/effect-modules.ts";

const isGlobalName = (
  sourceCode: SourceCode,
  node: ESTree.Node,
  name: string
): boolean => {
  if (node.type !== "Identifier" || node.name !== name) {
    return false;
  }

  const variable = resolveIdentifier(sourceCode, node);

  return variable === null || variable.defs.length === 0;
};

const isGlobalDate = (sourceCode: SourceCode, node: ESTree.Node): boolean =>
  isGlobalName(sourceCode, node, "Date") ||
  (node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier" &&
    node.property.name === "Date" &&
    isGlobalName(sourceCode, node.object, "globalThis"));

export const noCurrentDateRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Read the current time through `Clock` or `DateTime` from Effect, not `new Date()` or `Date()`.",
    },
    messages: {
      currentDate:
        "This reads the current time from the global `Date`. A test cannot control it with `TestClock`. Fix: use `DateTime.now`, `Clock.currentTimeMillis` or `DateTime.nowAsDate` from Effect.",
    },
  },
  createOnce(context) {
    return {
      NewExpression(node) {
        if (
          node.arguments.length === 0 &&
          isGlobalDate(context.sourceCode, node.callee)
        ) {
          context.report({ node, messageId: "currentDate" });
        }
      },
      CallExpression(node) {
        if (isGlobalDate(context.sourceCode, node.callee)) {
          context.report({ node, messageId: "currentDate" });
        }
      },
    };
  },
});
