# n8n-nodes-converge-speckle

The **Converge Speckle** node for n8n: documents and issues in [converge.ing](https://converge.ing), the Speckle-based Converge.

Using the IFC-based next.converge.ing instead? That is a separate package, `n8n-nodes-converge`. Both can be installed side by side. For raw Speckle data (objects, versions, webhooks) use `n8n-nodes-speckle`.

## Sign in

1. In Converge, open the account menu, choose **API tokens…** and create one. It starts with `cvg_` and is shown once.
2. In n8n, add a **Converge Speckle API** credential with that token. The base URL is `https://converge.ing`.

The node acts as that person, with their project roles.

## Operations

| Resource | Operations |
|---|---|
| Project | Get Many |
| Model | Get, Get Many |
| Document | Download, Get (with history), Get Many, Get Versions, Move, Set Classification, Set Gate (review, approve, verify, or withdraw), Set Suitability, Upload, Upload Version |
| Issue | Add Comment, Create, Get, Get Comments, Get Many, Update |

- Issues belong to a **model**, so issue operations ask for the project and then the model. The model list shows one entry per imported version, named by branch and date.
- **Upload** puts a file into WIP. With "Add Version if Name Exists", a file with the same name in the same folder gets a new version.

## Not covered yet

Drawings, clash checks, IDS checks, reports, notifications, transmittals and a trigger node.

## Develop

```bash
npm install
npm run lint
npm test
```
