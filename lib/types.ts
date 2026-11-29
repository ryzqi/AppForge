export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type RunStatus =
  | 'queued'
  | 'planning'
  | 'architecting'
  | 'awaiting_approval'
  | 'generating'
  | 'validating'
  | 'reviewing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ProductSpec {
  appName: string;
  tagline: string;
  targetUsers: string[];
  problem: string;
  coreFlows: { name: string; steps: string[] }[];
  features: { name: string; description: string; priority: 'must' | 'should' }[];
  pages: { name: string; purpose: string; keyElements: string[] }[];
  acceptanceCriteria: string[];
  assumptions: string[];
  outOfScope: string[];
}

export interface ArchitectureSpec {
  visualDirection: string;
  designTokens: {
    palette: string[];
    typography: string;
    spacing: string;
    radius: string;
  };
  pages: { name: string; sections: string[]; navigationLabel: string }[];
  components: { name: string; purpose: string; states: string[] }[];
  interactions: { trigger: string; behavior: string; persistence: 'local' | 'appforge' | 'none' }[];
  dataModel: { entity: string; fields: string[] }[];
  runtimeContract: { storageKeys: string[]; responsiveBreakpoints: string[] };
  acceptanceCriteria: string[];
}

export interface GeneratedFiles {
  'index.html': string;
  'styles.css': string;
  'app.js': string;
}

export interface EngineerOutput {
  files: GeneratedFiles;
  changeSummary: string;
  implementedFeatures: string[];
  knownLimitations: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: { file: string; message: string; severity: 'critical' | 'major' }[];
  warnings: { file: string; message: string }[];
  sanitized: {
    html: string;
    css: string;
    js: string;
  } | null;
}

export interface ReviewResult {
  status: 'pass' | 'needs_fix';
  summary: string;
  issues: {
    severity: 'critical' | 'major' | 'minor';
    file: string;
    description: string;
    suggestedFix: string;
  }[];
  passedCriteria: string[];
  unverifiedCriteria: string[];
}

export interface RunEvent {
  id: number;
  run_id: string;
  event_type: string;
  stage: string | null;
  agent_name: string | null;
  message: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface ShareLink {
  id: string;
  version_id: string;
  created_at: string;
  revoked_at: string | null;
}

export interface ProjectRecord {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  status: string;
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
}
