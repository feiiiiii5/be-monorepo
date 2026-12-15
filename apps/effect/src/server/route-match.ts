import { FindMyWay } from "effect/http";

export type RouteMatch = (method: string, url: string) => boolean;

export const matchStaticRoute = (path: FindMyWay.PathInput): RouteMatch => {
  const router = FindMyWay.make<true>();
  router.on("POST", path, true);
  router.on("OPTIONS", path, true);

  const findRoute = router.find.bind(router);

  return (method, url) =>
    (method === "POST" || method === "OPTIONS") &&
    findRoute(method, url) !== undefined;
};
