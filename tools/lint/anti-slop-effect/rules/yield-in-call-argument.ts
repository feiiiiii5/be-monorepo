import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

import { isFunction } from "../shared/effect-modules.ts";

const isCall = (
  node: ESTree.Node
): node is ESTree.CallExpression | ESTree.NewExpression =>
  node.type === "CallExpression" || node.type === "NewExpression";

const isArgumentOf = (
  call: ESTree.CallExpression | ESTree.NewExpression,
  child: ESTree.Node
): boolean => call.arguments.some((argument) => argument === child);

const enclosingCallArgument = (
  node: ESTree.YieldExpression
): ESTree.Node | undefined => {
  let child: ESTree.Node = node;
  let parent: ESTree.Node | null | undefined = node.parent;

  while (parent !== undefined && parent !== null && !isFunction(parent)) {
    if (isCall(parent) && isArgumentOf(parent, child)) {
      return parent;
    }

    child = parent;
    parent = parent.parent;
  }

  return undefined;
};

export const yieldInCallArgumentRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Bind each `yield*` to a name before a call uses it, so steps run in the order they are read.",
    },
    messages: {
      yieldInArgument:
        "This `yield*` runs inside the argument list of a call. A reader must read the call inside out to see which step runs first. Fix: bind the result to a `const` on its own line, then pass the name.",
    },
  },
  createOnce(context) {
    return {
      YieldExpression(node) {
        if (!node.delegate || enclosingCallArgument(node) === undefined) {
          return;
        }

        context.report({ node, messageId: "yieldInArgument" });
      },
    };
  },
});
