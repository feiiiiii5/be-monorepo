---
"@workspace/effect": minor
---

Add a Security Contact to the Effect app: `/.well-known/security.txt` (RFC 9116), made from `SECURITY_CONTACT`, `SECURITY_EXPIRES` and the optional `SECURITY_POLICY`. The route answers `404` when no contact is set.
