# Connector operation JSON Schema subset

Connector operation schemas use JSON Schema Draft 2020-12 syntax, converted at validation time by Zod 4's `fromJSONSchema` API. That API is semi-experimental and is not a complete JSON Schema validator. Connector schemas are therefore limited to these keywords:

- Annotations: `$schema` (must identify Draft 2020-12) and `title`.
- Types and object structure: `type`, `required`, `properties`, `additionalProperties`.
- Values and strings: `const`, `enum`, `pattern`, `minLength`, `maxLength`.
- Arrays and composition: `minItems`, `items`, `oneOf`.

Other keywords are rejected by BridgeLayer's specification validator. In particular, do not use `$ref`, `allOf`, `not`, `format`, or unknown extension keywords. These constructs either are unsupported or have not been verified to preserve their JSON Schema semantics through the current Zod converter.

The connector manifest stores credential references and non-secret configuration labels, not credential values. The known `destination` field is restricted to a lowercase label format. This cannot guarantee that arbitrary free-text fields, such as descriptions or operation schema annotations, never contain secrets; authors must keep credentials out of all specification text and values.
