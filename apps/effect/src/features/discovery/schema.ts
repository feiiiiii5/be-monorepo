import { Schema } from "effect";

export class NoSecurityContact extends Schema.TaggedError<NoSecurityContact>()(
  "NoSecurityContact",
  {
    fix: Schema.String,
    location: Schema.String,
    message: Schema.String,
  },
  {
    description: "The operator of this service published no security contact",
    identifier: "NoSecurityContact",
    httpApiStatus: 404,
  }
) {}
