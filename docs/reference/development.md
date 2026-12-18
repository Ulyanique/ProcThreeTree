# Test and deploy the project

## Edit the docs

Pages are markdown files in `docs/tutorials`, `guides`, `scenes`, `engines`, `library` and `reference`. Add a new page to `docs/site/pages.json` with a title, a description of 40 to 170 characters and its topics, then run `npm run docs:index` to refresh the folder list. Open `dist/docs/index.html` after `npm run docs` to preview the site. Put pictures in `docs/images` as WebP.

## Testing and deployment

![Mesh, depth-blended impostor and 100 instanced trees](../images/comparison.webp)

Use Chromium on PATH or set the `CHROME` environment variable to its executable. Browser tests use a temporary profile with SwiftShader and write images to `dist/test/`.

| Command                                                              | Coverage                                                                                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run library:stats`                                              | Refresh preset geometry counts after changing a generator or species. CI checks the committed index with `-- --check`.                                              |
| `npm test`                                                           | Deterministic geometry, materials, atlas allocation and worker behaviour                                                                                            |
| `ENTRY=test/bark-light.js npm run test:gpu`                          | Render the same oak under three light directions and check the response                                                                                             |
| `npm run test:gpu`                                                   | PBR channel export, mesh and impostor comparison, depth, lighting, LOD, instancing, seven atlas methods and bundle round trips                                      |
| `npm run build` then `npm run test:trace`                            | WebGL2 path tracing, sky and ground changes, HDR import, pause, PNG and species switching                                                                           |
| `npm run build` then `npm run test:editor` and `npm run test:panels` | Desktop workspace, mobile drawers, library sorting, rapid edits, exports and impostor baking                                                                        |
| `npm run build` then `npm run test:scene`                            | Scene Designer editing, terrain, save/reopen, Play/Stop, the exported ZIP player and Legacy Terrain                                                                 |
| `npm run build` then `npm run test:shader`                           | Live graph editing, preview lights, all nine examples, WebMCP, PBR channels, geometry and export checks                                                             |
| `npm run build` then `npm run test:sprites`                          | Desktop and mobile sprite previews, RPG Maker sheets, wind loops, lighting maps, directional strips and frame sequences                                             |
| `npm run build` then `npm run test:forest`                           | Forest filters, model reuse, meshlet ZIP, recipe loading, theme and Mobile preview                                                                                  |
| `npm run build` then `npm run test:exports`                          | Round-trip mesh exports and whole-plant geometry. Run `test:formats` or one of `test:models-1`, `test:models-2` and `test:models-3` to repeat a single browser job. |
| `npm run build` then `npm run test:bridge`                           | Four local editor channels, Studio downloads and binary transfers                                                                                                   |
| `npm run build` then `npm run guide:shots`                           | Capture the current Shape, LOD and Export screens with Chrome in `docs/images/screens`                                                                              |
| `npm run build` then `npm run release:pack`                          | Package smoke test, plugin kits, sample oak, offline guide and SHA-256 checksums in `dist/site/`                                                                    |
| `npm run docs`                                                       | Build the docs into `dist/docs`. Fails on a missing link, image or section.                                                                                         |
| `npm run test:guide` after packaging                                 | Docs search, filters, navigation, images and layout at four widths in Chromium                                                                                      |

For GitHub Pages, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The [workflow](../../.github/workflows/pages.yml) runs the unit and editor checks on pull requests and pushes to `main`. The workflow publishes a successful build on `main`. To redeploy, select **Actions → TreeGen Studio → Run workflow** on `main`. The site includes the multi-file editor, offline ZIP, module archive and checksums. After deployment the workflow verifies the editor bundles, gallery checksum manifest, downloads and docs. `assets/GALLERY-SHA256SUMS` lists the thumbnail hashes; from the published site root, verify them with `sha256sum --check assets/GALLERY-SHA256SUMS`. Browser test images stay out of the deployment.

For a release, update the package version, lockfile, README links and release notes in `CHANGELOG.md`. Refresh the fallback with `npm run build:pages`. A push to main with the exact commit subject `Release vX.Y.Z` matching the package version creates a GitHub release after the public files pass verification. Regular pushes and manual deployments only update Pages.

### Branch publishing fallback

The development entry point is `editor/index.html`. Use `npm run dev` for local edits. `npm run build` creates a multi-file site in `dist/` with external gallery images, plus a self-contained `dist/TreeGen.html` for offline use and browser tests. The site build also keeps the generation, forest and path tracing workers, the tree prompt model and the baked bark textures as separate fetched files; `scripts/check-web-build.js` fails the build if the initial JavaScript embeds them or exceeds its 7 MiB budget. Engine export templates and the Blender exporter load on demand when a scene is exported for an engine. The offline build strips that externalisation, inlines dynamic imports into one chunk and keeps every blob inside `dist/TreeGen.html`. The release pack publishes the multi-file site and includes the standalone file in the offline ZIP. The root `index.html` is a generated, self-contained snapshot. It lets Pages serve a working editor even if the repository is configured to publish directly from the root of `main` while the workflow runs. Run `npm run build:pages` to refresh the snapshot for a release. The Pages workflow always publishes its fresh build. Choosing **GitHub Actions** as the only source prevents competing deployments and keeps the offline ZIP available through updates.
