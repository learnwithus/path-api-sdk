// Type-check-only stand-in for the `#imports` alias that Nitro provides to server files. In a real
// Nuxt app the generated runtime config types include the `pathSDK` entry set by the module.
declare module "#imports" {
  export function useRuntimeConfig(event?: import("h3").H3Event): {
    public: { pathSDK: { courseId: string; pathUrl: string } };
  };
}
