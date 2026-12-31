import { defineNuxtRouteMiddleware } from "#app";
import { requireLearner } from "../composables/requireLearner";

export default defineNuxtRouteMiddleware((to) => requireLearner(to));
