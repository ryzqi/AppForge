import { generateStructured } from '@/lib/ai/provider';
import {
  architectureSchema,
  generatedFilesSchema,
  productSpecSchema,
  reviewSchema,
} from '@/lib/schemas/agents';
import { architectPrompt, engineerPrompt, pmPrompt, qaPrompt } from './prompts';
import type {
  ArchitectureSpec,
  GeneratedFiles,
  ProductSpec,
  ReviewResult,
  ValidationResult,
} from '@/lib/types';

export async function runProductAgent(userRequest: string, feedback?: string) {
  const prompt = `USER IDEA:\n${userRequest}\n\n${feedback ? `USER FEEDBACK ON PREVIOUS PLAN:\n${feedback}\n\nRevise the plan while preserving requirements that were not contradicted.` : ''}Produce the product specification.`;
  const result = await generateStructured({ schema: productSpecSchema, system: pmPrompt, prompt });
  return result.object as ProductSpec;
}

export async function runArchitectAgent(prd: ProductSpec) {
  const result = await generateStructured({
    schema: architectureSchema,
    system: architectPrompt,
    prompt: `PRODUCT SPECIFICATION:\n${JSON.stringify(prd)}\n\nProduce the implementation-ready architecture.`,
  });
  return result.object as ArchitectureSpec;
}

export async function runEngineerAgent(input: {
  request: string;
  prd: ProductSpec;
  architecture: ArchitectureSpec;
  previousFiles?: GeneratedFiles | null;
  repairNotes?: string[];
}) {
  const prompt = [
    `USER REQUEST:\n${input.request}`,
    `PRODUCT SPECIFICATION:\n${JSON.stringify(input.prd)}`,
    `ARCHITECTURE:\n${JSON.stringify(input.architecture)}`,
    input.previousFiles ? `EXISTING FILES (preserve working features):\n${JSON.stringify(input.previousFiles)}` : 'This is the initial implementation. Generate all files from scratch.',
    input.repairNotes?.length ? `REQUIRED FIXES:\n${input.repairNotes.map((x) => `- ${x}`).join('\n')}` : '',
    'Return all three complete files in the required schema.',
  ].filter(Boolean).join('\n\n');
  const result = await generateStructured({
    schema: generatedFilesSchema,
    system: engineerPrompt,
    prompt,
    temperature: 0.15,
  });
  return result.object;
}

export async function runQAAgent(input: {
  prd: ProductSpec;
  architecture: ArchitectureSpec;
  files: GeneratedFiles;
  validation: ValidationResult;
}) {
  const result = await generateStructured({
    schema: reviewSchema,
    system: qaPrompt,
    prompt: `PRODUCT SPECIFICATION:\n${JSON.stringify(input.prd)}\n\nARCHITECTURE:\n${JSON.stringify(input.architecture)}\n\nGENERATED FILES:\n${JSON.stringify(input.files)}\n\nDETERMINISTIC VALIDATION:\n${JSON.stringify({ valid: input.validation.valid, errors: input.validation.errors, warnings: input.validation.warnings })}\n\nReview the implementation.`,
    temperature: 0.1,
  });
  return result.object as ReviewResult;
}
