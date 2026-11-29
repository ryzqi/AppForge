import { z } from 'zod';

export const productSpecSchema = z.object({
  appName: z.string().min(1).max(60),
  tagline: z.string().min(1).max(120),
  targetUsers: z.array(z.string().min(1)).min(1).max(5),
  problem: z.string().min(1).max(500),
  coreFlows: z.array(z.object({ name: z.string(), steps: z.array(z.string()).min(2).max(8) })).min(1).max(5),
  features: z.array(z.object({ name: z.string(), description: z.string(), priority: z.enum(['must', 'should']) })).min(3).max(8),
  pages: z.array(z.object({ name: z.string(), purpose: z.string(), keyElements: z.array(z.string()).min(1).max(8) })).min(1).max(5),
  acceptanceCriteria: z.array(z.string()).min(3).max(12),
  assumptions: z.array(z.string()).max(8),
  outOfScope: z.array(z.string()).max(8),
});

export const architectureSchema = z.object({
  visualDirection: z.string().min(1).max(300),
  designTokens: z.object({
    palette: z.array(z.string()).min(3).max(8),
    typography: z.string(),
    spacing: z.string(),
    radius: z.string(),
  }),
  pages: z.array(z.object({ name: z.string(), sections: z.array(z.string()).min(1).max(10), navigationLabel: z.string() })).min(1).max(5),
  components: z.array(z.object({ name: z.string(), purpose: z.string(), states: z.array(z.string()).max(8) })).min(3).max(24),
  interactions: z.array(z.object({ trigger: z.string(), behavior: z.string(), persistence: z.enum(['local', 'appforge', 'none']) })).min(3).max(20),
  dataModel: z.array(z.object({ entity: z.string(), fields: z.array(z.string()).min(1).max(15) })).max(12),
  runtimeContract: z.object({ storageKeys: z.array(z.string()).max(12), responsiveBreakpoints: z.array(z.string()).min(2).max(4) }),
  acceptanceCriteria: z.array(z.string()).min(3).max(12),
});

export const generatedFilesSchema = z.object({
  files: z.object({
    // Caps are kept in sync with the model output budget (~8k tokens ≈ 28k chars)
    // so an oversized reply fails with a clear Zod error instead of a truncated payload.
    'index.html': z.string().min(30).max(6_000),
    'styles.css': z.string().min(20).max(9_500),
    'app.js': z.string().min(20).max(12_500),
  }),
  changeSummary: z.string().min(1).max(1000),
  implementedFeatures: z.array(z.string()).max(20),
  knownLimitations: z.array(z.string()).max(12),
});

export const reviewSchema = z.object({
  status: z.enum(['pass', 'needs_fix']),
  summary: z.string().min(1).max(1000),
  issues: z.array(z.object({
    severity: z.enum(['critical', 'major', 'minor']),
    file: z.string(),
    description: z.string(),
    suggestedFix: z.string(),
  })).max(20),
  passedCriteria: z.array(z.string()).max(20),
  unverifiedCriteria: z.array(z.string()).max(20),
});

export type ProductSpecInput = z.infer<typeof productSpecSchema>;
export type ArchitectureInput = z.infer<typeof architectureSchema>;
export type GeneratedFilesInput = z.infer<typeof generatedFilesSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
