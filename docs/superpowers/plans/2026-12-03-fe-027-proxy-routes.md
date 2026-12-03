# FE-027 Proxy Routes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Execute inline with review checkpoints. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let administrators create and edit API routes backed by active integration endpoints while preserving built-in route behavior.

**Architecture:** Extend the gateway route wire models with backend proxy fields and add route-type-specific normalization and validation in the existing routes options module. Reuse the existing integration list and endpoint APIs, keep selection state in the existing drawer, and render the returned proxy metadata in the route table.

**Tech Stack:** Vue 3, TypeScript, Ant Design Vue, Vitest.

**Spec:** `docs/tasks/FE-027.md`; related API decisions in `docs/design/api-gateway-console.md`.

## Global Constraints

- Do not modify `packages/**`.
- Do not add static routes or dependencies.
- Built-in route behavior remains unchanged.
- Use backend-provided integration and endpoint data.
- Surface backend business messages.

---

### Task 1: Add proxy route models and form behavior

**Files:**

- Modify: `apps/admin/src/api/model/gateway.ts`
- Modify: `apps/admin/src/views/open-platform/routes/options.ts`
- Modify: `apps/admin/src/views/open-platform/routes/route-form-drawer.vue`
- Test: `apps/admin/src/views/open-platform/routes/__tests__/options.test.ts`

**Interfaces:** The drawer uses `GatewayRouteDraft` to hold both built-in and proxy values. `normalizeGatewayRoute` produces the backend `GatewayRouteInput`, including `route_type`, `integration_id`, and `endpoint_id` only for proxy routes.

- [ ] Add optional proxy fields and route type to the gateway API input/list models.
- [ ] Extend the draft, clear the inactive route type's selections, and validate proxy requirements, prefix, endpoint method, and path-parameter consistency.
- [ ] Load integrations and endpoints through existing APIs, filter active endpoints, suggest a path without overwriting user edits, and make type read-only while editing.
- [ ] Add unit tests for type switching, payload shape, path suggestions, path-parameter validation, and proxy form validation.
- [ ] Run the focused options test and fix any failures.

### Task 2: Render proxy route metadata and verify delivery

**Files:**

- Modify: `apps/admin/src/views/open-platform/routes/index.vue`
- Modify: `docs/tasks/FE-027.md`

- [ ] Add route type and upstream columns, linking the upstream to its integration endpoint view using the existing dynamic route registry.
- [ ] Run focused unit tests, lint, typecheck, and build.
- [ ] Attempt the requested UI acceptance checks, capture screenshots for acceptance items 5 and 6 when the test environment supports them, and record evidence in the task card.
- [ ] Clean up only test data created during acceptance and record the cleanup command and result in the task card.
