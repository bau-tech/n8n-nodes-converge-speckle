# n8n-nodes-converge-speckle

The **Converge Speckle** node for n8n: documents and issues in [converge.ing](https://converge.ing), the Speckle-based Converge.

Using the IFC-based next.converge.ing instead? That is a separate package, [`n8n-nodes-converge`](https://github.com/bau-tech/n8n-nodes-converge). Both can be installed side by side. For raw Speckle data (objects, versions, webhooks) use `n8n-nodes-speckle`.

## Install

In n8n, open **Settings > Community Nodes > Install** and enter `n8n-nodes-converge-speckle`.

To run it from source instead, on the machine that runs n8n (Node.js 20.19 or newer):

```bash
mkdir -p ~/n8n-custom-nodes && cd ~/n8n-custom-nodes
git clone https://github.com/bau-tech/n8n-nodes-converge-speckle.git
cd n8n-nodes-converge-speckle
npm install
npm run build
```

Set `N8N_CUSTOM_EXTENSIONS` to the full path of the `n8n-custom-nodes` folder and restart n8n.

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
| Drawing | Generate (floor plans, sections, elevations), Get Job, Get Many, Get Register (PDF or XLSX) |
| Clash Check | Run, Get Job, Get Runs, Get Run, Review (accept or reopen) |
| IDS Check | Upload File, Get Files, Run, Get Job, Get Latest Results |
| Report | Generate (PDF, DOCX or XLSX; return the file or save it to Documents), Get Types |
| Classification | Get Many, Set, Delete and Apply Overrides (the IFC class and category of elements) |
| Transmittal | Get Many, Get, Get Recipients, Get Purpose Codes, Issue, Acknowledge, Download |
| Issue | Add Comment, Create, Get, Get Comments, Get Many, Update |

- Issues belong to a **model**, so issue operations ask for the project and then the model. The model list shows one entry per imported version, named by branch and date.
- **Upload** puts a file into WIP. With "Add Version if Name Exists", a file with the same name in the same folder gets a new version.

- **Generate** draws into Documents as PDF and DXF. With "Keep Updated", Converge redraws the set when a new model version arrives. Download a drawing with Document → Download.

- **Clash Check → Run** takes one or more rules, each with a selector such as `IfcWall`, and can compare two models. With "One Item per Clash" each clash has a `clash_key` for **Review**.
- **IDS files** belong to one model version.

- **Transmittal → Issue** sends Shared or Published documents to project members, who are notified and by default emailed.

## Trigger

**Converge Speckle Trigger** starts the workflow as soon as Converge reports a change:

| Event | Fires when |
|---|---|
| Document Changed | a document is new, has a new version, changes status, or is signed off or given a suitability code |
| Drawing Changed | the same, for drawings only (PDFs by default) |
| Issue Created or Updated | an issue is new, edited or commented, in one model or in every model of the project |
| Model Ready | a newly imported model version has finished processing |
| New Model | a project gets a model it did not have; checked once a minute |
| New Notification | you get a new notification in Converge |
| New Project | you get a role on a project, whether you created it or were added |

Publishing the workflow registers a webhook in Converge, and unpublishing removes it. Converge has
to be able to reach your n8n webhook address, and only a server admin may use an address in a
private network. Each call is signed, and the node checks the signature. Resetting the account's
password ends its webhooks, so publish the workflow again afterwards.

**New Model** looks at the Speckle server, so it can take about a minute, and Model Ready follows
once the model has been analysed. **New Project** needs no project and counts projects in a Converge
Workspace.

## Develop

```bash
npm install
npm run lint
npm test
```
