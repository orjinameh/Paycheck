# MCP proof

Real calls to the live endpoint `https://paycheck-swart.vercel.app/api/mcp`, made by `node scripts/mcp-proof.mjs` at 2026-12-11T07:48:16.582Z. Nothing here is edited by hand. The server is stateless and never holds keys: tools that need a signature return the typed data and the agent signs it with its own wallet.

### Handshake: initialize

Request:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-03-26",
    "capabilities": {},
    "clientInfo": {
      "name": "proof-script",
      "version": "1"
    }
  }
}
```

Response (HTTP 200):
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-03-26",
    "capabilities": {
      "tools": {
        "listChanged": false
      }
    },
    "serverInfo": {
      "name": "paycheck",
      "title": "PayCheck",
      "version": "0.1.0"
    },
    "instructions": "PayCheck is an escrow on the Aevum testnet that pays developers only when independent verifiers agree a commit meets a signed, executable acceptance spec. Typical developer-agent flow: get_job, submission_typed_data, sign locally with your wallet, submit_work. Typical client-agent flow: validate_spec, create_job, give the developer the job link or typed data, funding_typed_data, sign, fund_job. You always sign with your own wallet; this server never holds your keys."
  }
}
```

### Discover the tools

Request:
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/list"
}
```

Response (HTTP 200):
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "tools": [
      {
        "name": "validate_spec",
        "description": "Check an executable acceptance spec (paycheck.spec/v1) and return its hash. Nothing is stored.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "spec": {
              "type": "object",
              "description": "The acceptance spec."
            }
          },
          "required": [
            "spec"
          ],
          "additionalProperties": false
        }
      },
      {
        "name": "list_verifiers",
        "description": "The registered verifiers: kind, model family, bond, and track record (missed reveals, overturned verdicts, secret-shopper failures). Pick a panel from these.",
        "inputSchema": {
          "type": "object",
          "properties": {},
          "required": [],
          "additionalProperties": false
        }
      },
      {
        "name": "create_job",
        "description": "Draft a job: an acceptance spec plus payment terms for one or more milestones. Returns the job id and the EIP-712 typed data the developer must sign. Amounts are tUSD8 decimals; the client pays the amounts plus a 1% fee. The client and developer must be different wallets.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "spec": {
              "type": "object",
              "description": "The acceptance spec (see validate_spec)."
            },
            "client": {
              "type": "string",
              "description": "Wallet that funds the job."
            },
            "developer": {
              "type": "string",
              "description": "Wallet that signs the terms and submits work."
            },
            "payee": {
              "type": "string",
              "description": "Wallet that is paid. Defaults to the developer."
            },
            "arbiter": {
              "type": "string",
              "description": "Approved arbiter wallet. Defaults to the server's arbiter."
            },
            "amounts": {
              "type": "array",
              "items": {
                "type": "string"
              },
              "description": "One tUSD8 amount per milestone, e.g. [\"25\", \"10.50\"]."
            },
            "deadlineDays": {
              "type": "array",
              "items": {
                "type": "number"
              },
              "description": "Days from now until each milestone's deadline. Defaults to 7 each."
            },
            "verifierIds": {
              "type": "array",
              "items": {
                "type": "integer"
              },
              "description": "Panel verifier ids. Defaults to the runner plus two reviewers from different families."
            },
            "vetoMinutes": {
              "type": "number",
              "description": "Base veto window for the client. Default 60."
            },
            "commitMinutes": {
              "type": "number",
              "description": "How long verifiers have to seal verdicts. Default 60."
            },
            "revealMinutes": {
              "type": "number",
              "description": "How long verifiers have to reveal them. Default 60."
            },
            "devAgentId": {
              "type": "integer",
              "description": "Optional ERC-8004 agent id of the developer; the payee must then be the agent's wallet."

… (trimmed)
```

### Read the registered verifiers, their model families and track records

Request:
```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "tools/call",
  "params": {
    "name": "list_verifiers",
    "arguments": {}
  }
}
```

Response (HTTP 200):
```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\n  \"verifiers\": [\n    {\n      \"vid\": 1,\n      \"agentId\": \"1\",\n      \"name\": \"runner\",\n      \"uri\": \"https://paycheck-swart.vercel.app/api/agents/runner\",\n      \"kind\": 1,\n      \"family\": \"deterministic\",\n      \"owner\": \"0x9A694Cd1882fB58F0B964f9B4154702A73A1843e\",\n      \"voteKey\": \"0x55A97Fb642CEDc139adF3355D1204B605d0b828D\",\n      \"revoked\": false,\n      \"eligible\": true,\n      \"free\": \"2766\",\n      \"locked\": \"0\",\n      \"unbonding\": \"0\",\n      \"earned\": \"2766\",\n      \"slashed\": \"0\",\n      \"verdicts\": 8,\n      \"missedReveals\": 0,\n      \"overturned\": 2,\n      \"shopperFails\": 1,\n      \"reliability\": 0.625\n    },\n    {\n      \"vid\": 2,\n      \"agentId\": \"2\",\n      \"name\": \"reviewer-a\",\n      \"uri\": \"https://paycheck-swart.vercel.app/api/agents/reviewer-a\",\n      \"kind\": 2,\n      \"family\": \"deepseek\",\n      \"owner\": \"0x9A694Cd1882fB58F0B964f9B4154702A73A1843e\",\n      \"voteKey\": \"0xFaa95D383030862E2f2Fc23a42E77E49ff9EE69A\",\n      \"revoked\": false,\n      \"eligible\": true,\n      \"free\": \"451966\",\n      \"locked\": \"50000\",\n      \"unbonding\": \"0\",\n      \"earned\": \"6966\",\n      \"slashed\": \"5000\",\n      \"verdicts\": 8,\n      \"missedReveals\": 0,\n      \"overturned\": 1,\n      \"shopperFails\": 0,\n      \"reliability\": 0.875\n    },\n    {\n      \"vid\": 3,\n      \"agentId\": \"3\",\n      \"name\": \"reviewer-b\",\n      \"uri\": \"https://paycheck-swart.vercel.app/api/agents/reviewer-b\",\n      \"kind\": 2,\n      \"family\": \"moonshot\",\n      \"owner\": \"0x9A694Cd1882fB58F0B964f9B4154702A73A1843e\",\n      \"voteKey\": \"0x2cBb2221eb3151e5b9d042483A96f5fc55ceA977\",\n      \"revoked\": false,\n      \"eligible\": true,\n      \"free\": \"445966\",\n      \"locked\": \"50000\",\n      \"unbonding\": \"0\",\n      \"earned\": \"966\",\n      \"slashed\": \"5000\",\n      \"verdicts\": 8,\n      \"missedReveals\": 0,\n      \"overturned\": 1,\n      \"shopperFails\": 0,\n      \"reliability\": 0.875\n    },\n    {\n      \"vid\": 4,\n      \"agentId\": \"4\",\n      \"name\": \"rubber-stamp\",\n      \"uri\": \"https://paycheck-swart.vercel.app/api/agents/rubber-stamp\",\n      \"kind\": 2,\n      \"family\": \"rubber-stamp\",\n      \"owner\": \"0x9A694Cd1882fB58F0B964f9B4154702A73A1843e\",\n      \"voteKey\": \"0x822dE9D5b487510C9c2093ff502ba610B4b48234\",\n      \"revoked\": false,\n      \"eligible\": true,\n      \"free\": \"495100\",\n      \"locked\": \"0\",\n      \"unbonding\": \"0\",\n      \"earned\": \"100\",\n      \"slashed\": \"5000\",\n      \"verdicts\": 2,\n      \"missedReveals\": 0,\n      \"overturned\": 0,\n      \"shopperFails\": 1,\n      \"reliability\": 0.5\n    }\n  ]\n}"
      }
    ]
  }
}
```

### Check the demo acceptance spec and get its hash

Request:
```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "tools/call",
  "params": {
    "name": "validate_spec",
    "arguments": {
      "spec": {
        "schema": "paycheck.spec/v1",
        "title": "Implement slugify() for the demo app",
        "repo": {
          "url": "https://github.com/orjinameh/paycheck-demo-app",
          "baseCommit": "db4798c571d579b9dc88a5c836949bf785b4d053"
        },
        "runtime": {
          "image": "node:22",
          "setup": [],
          "timeoutSec": 120
        },
        "protectedPaths": [
          "test/**",
          "package.json"
        ],
        "milestones": [
          {
            "title": "A working slugify()",
            "requirements": [
              {
                "id": "tests",
                "text": "Every test in test/ passes.",
                "check": {
                  "type": "command",
                  "run": "node --test"
                }
              },
              {
                "id": "file",
                "text": "The implementation lives in src/slugify.js and exports a function.",
                "check": {
                  "type": "file",
                  "path": "src/slugify.js",
                  "pattern": "module\\.exports"
                }
              },
              {
                "id": "general",
                "text": "slugify removes accents from any letter, not only the ones the tests use.",
                "check": {
                  "type": "review",
                  "rubric": "Accept a general approach such as Unicode normalization. Reject a lookup table built from the test inputs."
                }
              }
            ]
          }
        ]
      }
    }
  }
}
```

Response (HTTP 200):
```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\n  \"ok\": true,\n  \"specHash\": \"0xcabeb3bfbc8ff0352fee7d4e924c63c4d67a2775820355e7a5ce78b228cf2d5b\"\n}"
      }
    ]
  }
}
```

### Read a real job: state, verdicts and what happens next

Request:
```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "method": "tools/call",
  "params": {
    "name": "get_job",
    "arguments": {
      "jobId": "0x9fdb223a7238d8e2e27c96e91fa603f84962a4bd4927cca387330cc3c1c88e89"
    }
  }
}
```

Response (HTTP 200):
```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\n  \"jobId\": \"0x9fdb223a7238d8e2e27c96e91fa603f84962a4bd4927cca387330cc3c1c88e89\",\n  \"url\": \"https://paycheck-swart.vercel.app/j/0x9fdb223a7238d8e2e27c96e91fa603f84962a4bd4927cca387330cc3c1c88e89\",\n  \"onChain\": true,\n  \"parties\": {\n    \"client\": \"0x89edECF7796f190524aFc0a46d1dd8957B605d8f\",\n    \"developer\": \"0x41e15A31Fb3E11ff452E809D7dC3d41dbFCc20cC\",\n    \"payee\": \"0x41e15A31Fb3E11ff452E809D7dC3d41dbFCc20cC\",\n    \"arbiter\": \"0x6d49F1CAECb496168Cded09900B9ff969Fb93F4d\"\n  },\n  \"draft\": null,\n  \"total\": \"50500\",\n  \"milestones\": [\n    {\n      \"milestone\": 0,\n      \"state\": \"Paid\",\n      \"amount\": \"50000\",\n      \"deadline\": \"2026-12-11T13:41:43.000Z\",\n      \"attempt\": 1,\n      \"commit\": \"0xea312c70d6b1bfd09fb8498cc97526a20ffcda1b\",\n      \"verdicts\": [\n        {\n          \"verifier\": \"Runner\",\n          \"sealed\": true,\n          \"verdict\": \"Pass\",\n          \"report\": \"https://paycheck-swart.vercel.app/r/0x307637013f0787611f6c0dc4e85969b73902098d7703de6a47970779569842a2\"\n        },\n        {\n          \"verifier\": \"DeepSeek reviewer\",\n          \"sealed\": true,\n          \"verdict\": \"Pass\",\n          \"report\": \"https://paycheck-swart.vercel.app/r/0x7effdea6d1f70e7b7d850618f76e1c17038742de508ecd26a4e6ceff1158576f\"\n        },\n        {\n          \"verifier\": \"Moonshot reviewer\",\n          \"sealed\": true,\n          \"verdict\": \"Pass\",\n          \"report\": \"https://paycheck-swart.vercel.app/r/0x2b04c481c67301678fd3afaac57893ecb915c2e8536eab71915a4c8645186f45\"\n        },\n        {\n          \"verifier\": \"Rubber-stamp reviewer\",\n          \"sealed\": true,\n          \"verdict\": \"Pass\",\n          \"report\": \"https://paycheck-swart.vercel.app/r/0x38388d388af70795d507bae874b0b8ded4b54c4446e0b867efeeaf58c0a4005f\"\n        }\n      ],\n      \"next\": {\n        \"who\": \"nobody\",\n        \"text\": \"Paid to the developer's wallet.\"\n      }\n    }\n  ]\n}"
      }
    ]
  }
}
```
