# Redline: exported from the Claude artifact, 15 Dec 2026

- index.html: the page (sha256 matches artifact version 1797282042-1733)
- app.js: a BUNDLED, MINIFIED build. It contains Three.js r169, GLTFLoader and
  the Redline app code compiled together. It is not readable source.
- model/CarConcept.glb: the ORIGINAL Khronos "Car Concept" model (10 MB),
  CC BY 4.0, from github.com/KhronosGroup/glTF-Sample-Assets.
  The artifact used a compressed 3.3 MB copy of it, embedded as base64 inside
  a 4.4 MB file called car-model.js (window.__CAR_GLB__). That file is not
  included: compression becomes a build step in the new project instead.
