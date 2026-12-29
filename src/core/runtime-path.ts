export const defaultRuntimeFile = 'ce-tailor-runtime/types.xml';
export const emptyRuntime = '<types/>\n';

const runtimeFiles = [defaultRuntimeFile, 'Custom_CE/' + defaultRuntimeFile];

export function isRuntimeFile(file: string): boolean {
  return runtimeFiles.some(candidate => candidate.toLowerCase() === file.toLowerCase());
}
