import { FindMyWay } from "effect/http";

export type RouteMatch = (url: string) => boolean;

export const matchStaticRoute = (path: FindMyWay.PathInput): RouteMatch => {
  const router = FindMyWay.make<true>();

  router.on("POST", path, true);

  const findRoute = router.find.bind(router);

  return (url) => findRoute("POST", url) !== undefined;
};
