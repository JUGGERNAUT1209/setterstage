// Prompt length limits per model, in characters. Only limits confirmed from the provider's
// documentation are listed; anything else is assumed to take long prompts.
export const PROMPT_LIMITS = {
  'magnific-one': 2000,
  'nano-banana-pro-flash': 12000,
};
export const promptLimit = (modelId) => PROMPT_LIMITS[modelId] || null;
