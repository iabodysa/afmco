import { mountVueIsland } from "@framework/ui/island";

import Page from "./employee_profile_afmco.vue";

export const mount = (el, context) => mountVueIsland(el, { ...context, component: Page });
