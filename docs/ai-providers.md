# AI providers

In **AI settings**, choose OpenAI, DeepSeek, or Custom compatible API. Enter a key
issued by that provider, select a model, and save. **List models** retrieves model
IDs; **Test model access** checks model visibility, not generation or billing.
DeepSeek defaults to `deepseek-flash`. PDF/image support depends on the selected
model. Unsupported inputs return a provider error; they are not silently removed.

OpenAI continues to use Responses. DeepSeek uses Chat Completions with JSON output;
AutoVISA converts document/image inputs and checks the returned JSON structure.
Custom APIs can select either protocol. Chat APIs must accept JSON output and the
selected model's input types. Choose default reasoning effort if a model does not
support that parameter. A compatible endpoint does not guarantee every model
supports AutoVISA's full document workflow.

Keys remain session-only on hosted sites and are cleared on sign-out/session expiry.
Changing provider or API base URL clears the previous key. OpenAI organization and
project headers are sent only to the OpenAI preset. Existing OpenAI configurations
continue to work. Neither provider selection nor model listing bypasses provider
region, billing, or model access restrictions.

## Hosted custom endpoints

OpenAI and DeepSeek official base URLs are built in. To allow another trusted API,
the administrator adds its exact HTTPS base URL to the service environment:

```ini
AUTOVISA_AI_BASE_URLS=https://provider.example/v1,https://another.example/api/v1
```

Restart `autovisa-public` after updating its environment file. Only add trusted
public provider endpoints; never add internal services or cloud metadata addresses.
URLs with credentials, query strings, fragments, or nonstandard ports are rejected,
and provider requests never follow redirects. Users cannot override the built-in
provider URLs. This limits server-side requests to administrator-approved services.

Protocol references: [DeepSeek API](https://api-docs.deepseek.com/),
[Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/).

## Verification

`node --test tools/ai-provider.test.cjs tools/account-auth.test.cjs`

The provider tests use synthetic credentials and mocked responses. They cover
credential isolation, switching providers, permitted destinations, request/response
conversion, invalid/truncated output, and preservation of the OpenAI protocol.
They do not establish live account quota or generation access.
