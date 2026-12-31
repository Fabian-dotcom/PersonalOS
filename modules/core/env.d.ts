// Ambient-Deklarationen für modules/core (Expo ersetzt process.env zur Build-Zeit).
declare const process: {
  env: Record<string, string | undefined>;
  NODE_ENV?: string;
};
