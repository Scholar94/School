// AI-ready layer. Optional provider; the app works without one. Output is always a draft needing teacher review.
export const TASKS = ['lessonNote', 'questions', 'assessment', 'performanceAnalysis', 'learningRecommendations', 'reportComment', 'topicExplanation'];
export function createAssistant(provider = null) {
  return { available: !!provider,
    async suggest(task, input, teacher) {
      if (!TASKS.includes(task)) throw new Error('Unknown AI task');
      if (!provider) throw new Error('No AI provider is configured. This feature is optional.');
      if (!teacher?.uid) throw new Error('A signed-in teacher is required');
      return { task, draft: await provider.generate(task, input), status: 'needs-review', verified: false, generatedAt: Date.now(), notice: 'AI-generated draft. Review before use. Not verified.' };
    } };
}
export function acceptDraft(d, teacher, editedText) { if (!editedText?.trim()) throw new Error('Review and confirm the text before publishing'); return { ...d, draft: editedText, status: 'reviewed', reviewedBy: teacher.uid }; }
export const canPublish = d => d.status === 'reviewed';