import { defineRule } from "@oxlint/plugins";
import type { ESTree, SourceCode } from "@oxlint/plugins";

import { resolveIdentifier } from "../shared/effect-modules.ts";

const callbackMethods = new Set([
  "every",
  "filter",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "flatMap",
  "forEach",
  "map",
  "some",
]);

const mapperMethods = new Set(["from", "fromAsync"]);

const isEffectSource = (source: string): boolean =>
  /^effect(?:\/|$)/u.test(source);

const isEffectImport = (
  sourceCode: SourceCode,
  identifier: ESTree.IdentifierReference
): boolean => {
  const definition = resolveIdentifier(sourceCode, identifier)?.defs[0];

  return (
    definition?.type === "ImportBinding" &&
    definition.parent?.type === "ImportDeclaration" &&
    isEffectSource(definition.parent.source.value)
  );
};

const thisArgumentOf = (
  node: ESTree.CallExpression
): ESTree.Node | undefined => {
  if (
    node.callee.type !== "MemberExpression" ||
    node.callee.computed ||
    node.callee.property.type !== "Identifier"
  ) {
    return undefined;
  }

  const method = node.callee.property.name;

  if (callbackMethods.has(method)) {
    return node.arguments[1];
  }

  return mapperMethods.has(method) ? node.arguments[2] : undefined;
};

export const noArrayMethodThisArgumentRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow the `thisArg` of array iteration methods, but allow data-first calls of Effect modules.",
    },
    messages: {
      thisArgument:
        "This passes `thisArg` to an array iteration method. A reader must find which `this` the callback sees. Fix: use an arrow function that closes over the value.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const thisArgument = thisArgumentOf(node);

        if (
          thisArgument === undefined ||
          node.callee.type !== "MemberExpression"
        ) {
          return;
        }

        const receiver = node.callee.object;

        if (
          receiver.type === "Identifier" &&
          isEffectImport(context.sourceCode, receiver)
        ) {
          return;
        }

        context.report({ node: thisArgument, messageId: "thisArgument" });
      },
    };
  },
});
