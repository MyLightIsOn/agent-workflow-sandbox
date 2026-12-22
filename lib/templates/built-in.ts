import { MarkerType, type Edge } from '@xyflow/react';
import type { TypedNode } from '@/types';
import { DEFAULT_PROVIDER_ORDER, defaultModelFor } from '@/lib/providers/default-model';

export interface BuiltInTemplate {
  id: string;
  name: string;
  description: string;
  node_count: number;
  node_types: string[]; // all type strings in node order, including duplicates
  /**
   * `model` is the "provider/model-id" every agent and LLM judge starts with.
   * The templates page passes the default for the keys the user has; agents
   * still start in mock mode.
   */
  buildWorkflow: (model?: string) => { nodes: TypedNode[]; edges: Edge[] };
}

// What a template uses when no model is passed (tests, server rendering)
const FALLBACK_MODEL = defaultModelFor(DEFAULT_PROVIDER_ORDER[0]);

/**
 * What each template's agents reply in mock mode, so a mock run shows the shape
 * of a real one (and the code templates have code to run). An agent cannot see
 * its input in mock mode, so replies about a document or fetched data say that
 * they are placeholders.
 */
const MOCK = {
  documentSummary: [
    'Mock summary (no model was called, so this does not describe your document):\n\n- The main finding, stated in one sentence.\n- The evidence the document gives for it.\n- A second finding or a limitation the authors note.\n- The conclusion and what it means in practice.',
  ],
  ragAnalysis: [
    'Mock analysis (no model was called, so this does not describe your document):\n\n**Main themes**\n\n1. The first theme that runs through the chunks.\n2. A second theme that supports or complicates it.\n\n**Key insights**\n\n- The most important concept and why it matters.\n- How the themes connect across the chunks.',
  ],
  extractor: [
    'Mock extraction (no model was called):\n\n- Fact 1: a figure or date stated in the document.\n- Fact 2: a named result or measurement.\n- Fact 3: a comparison the document makes.',
  ],
  contextualizer: [
    'Mock context (no model was called): the document sits in a wider debate, its findings matter to the people who work in that field, and the open question is how far the results apply elsewhere.',
  ],
  synthesizer: [
    'Mock report (no model was called):\n\n**Facts.** The extracted figures and results, in order of importance.\n\n**Context.** What they mean against the bigger picture.\n\n**Conclusion.** The facts support the document\'s main claim, with the limits noted above.',
  ],
  weather: [
    'Sunny, 75°F and a light breeze: about as good as it gets.\n\n1. Take a long walk or a bike ride while the wind is low.\n2. Eat outside: a picnic or a patio lunch.\n3. Do the outdoor job you have been putting off.\n\n(Mock reply: no model was called.)',
  ],
  travel: [
    'A few tips: book flights midweek, keep one flexible day in the plan, and carry a paper copy of your bookings.\n\n1. Lisbon, for food and walkable hills.\n2. Kyoto, for temples and gardens.\n3. Vancouver, for city and mountains in one trip.\n\n(Mock reply: no model was called.)',
  ],
  urgent: [
    'We are treating this as a security incident. Do these now:\n\n1. Change your password from a device you trust.\n2. Sign out of all other sessions.\n3. Turn on two-factor authentication.\n4. Check recent activity and note anything you do not recognise.\n5. Reply with the times of the unknown logins so we can trace them.\n\nYour files are being locked while we investigate. (Mock reply: no model was called.)',
  ],
  standard: [
    'Thanks for getting in touch. We have logged your request and a support agent will reply within one business day. In the meantime, the help centre covers the most common questions. (Mock reply: no model was called.)',
  ],
  searchSummary: [
    'Mock report (no model was called, so this does not reflect the search results):\n\nThe first paragraph would state the main development the results agree on.\n\nThe second would give the supporting detail: who did what, and when.\n\nThe third would say what is still uncertain and what to watch next.',
  ],
  fibonacci: [
    '// Mock reply: a program written in advance, not by a model\nconst count = 15;\nconst numbers = [0, 1];\nwhile (numbers.length < count) {\n  numbers.push(numbers[numbers.length - 1] + numbers[numbers.length - 2]);\n}\nconsole.log(`First ${count} Fibonacci numbers:`);\nconsole.log(numbers.join(\', \'));',
  ],
  dataAnalysis: [
    'Mock analysis (no model was called, so this does not reflect the fetched data):\n\n1. **Summary.** What the dataset contains and how many records it has.\n2. **Observations.** Two or three patterns, such as shared domains or clusters of locations.\n3. **Conclusion.** What the data would be useful for.',
  ],
  dbReport: [
    'Mock report (no model was called, so this does not reflect the query results):\n\n1. **Data returned.** The columns and the number of rows.\n2. **Key observations.** The newest and oldest records, and anything missing.\n3. **Patterns.** Any trend in sign-up dates or email domains.',
  ],
  arrayMethods: [
    '// Mock reply: a program written in advance, not by a model\nconst prices = [5, 12, 8, 30, 3];\n\nconsole.log(\'map (add tax):\', prices.map(p => +(p * 1.2).toFixed(2)));\nconsole.log(\'filter (over 6):\', prices.filter(p => p > 6));\nconsole.log(\'reduce (total):\', prices.reduce((sum, p) => sum + p, 0));\nconsole.log(\'find (first over 10):\', prices.find(p => p > 10));\nconsole.log(\'sort (ascending):\', [...prices].sort((a, b) => a - b));',
  ],
};

// Helper used by several samples
const edge = (source: string, target: string, extra?: Partial<Edge>): Edge => ({
  id: crypto.randomUUID(),
  source,
  target,
  markerEnd: { type: MarkerType.ArrowClosed },
  ...extra,
});

export const BUILT_IN_TEMPLATES: BuiltInTemplate[] = [
  {
    id: 'document-summarizer',
    name: 'Document Summarizer',
    description: 'Upload a PDF and get a concise summary using an LLM agent.',
    node_count: 3,
    node_types: ['document', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const doc: TypedNode = {
        id: crypto.randomUUID(), type: 'document', position: { x: 30, y: 90 },
        data: { name: 'Research Paper', fileName: '', fileType: 'pdf', content: '', size: 0, uploadedAt: new Date().toISOString() },
      } as TypedNode;
      const agent: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 210, y: 90 },
        data: { name: 'Summarizer', model: model, mockResponses: MOCK.documentSummary, prompt: 'Summarize the above document in 3-5 clear bullet points. Focus on the key findings and main conclusions.', mode: 'mock', streaming: true, temperature: 0.3 },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 390, y: 90 },
        data: { name: 'Summary', preview: '' },
      } as TypedNode;
      return {
        nodes: [doc, agent, result],
        edges: [
          edge(doc.id, agent.id),
          edge(agent.id, result.id),
        ],
      };
    },
  },
  {
    id: 'rag-pipeline',
    name: 'RAG Pipeline',
    description: 'Chunk a document and analyze it with a context-aware LLM agent.',
    node_count: 4,
    node_types: ['document', 'chunker', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const doc: TypedNode = {
        id: crypto.randomUUID(), type: 'document', position: { x: 30, y: 90 },
        data: { name: 'Long Article', fileName: '', fileType: 'txt', content: '', size: 0, uploadedAt: new Date().toISOString() },
      } as TypedNode;
      const chunker: TypedNode = {
        id: crypto.randomUUID(), type: 'chunker', position: { x: 210, y: 90 },
        data: { name: 'Smart Chunker', strategy: 'semantic', chunkSize: 500, overlap: 50 },
      } as TypedNode;
      const agent: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 90 },
        data: { name: 'Analyzer', model: model, mockResponses: MOCK.ragAnalysis, prompt: 'Based on the document chunks above, identify the main themes and provide key insights. What are the most important concepts discussed?', mode: 'mock', streaming: true, temperature: 0.5 },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 90 },
        data: { name: 'Analysis', preview: '' },
      } as TypedNode;
      return {
        nodes: [doc, chunker, agent, result],
        edges: [
          edge(doc.id, chunker.id),
          edge(chunker.id, agent.id),
          edge(agent.id, result.id),
        ],
      };
    },
  },
  {
    id: 'multi-agent-analysis',
    name: 'Multi-Agent Analysis',
    description: 'Run two agents in parallel on a document, then synthesize their outputs.',
    node_count: 5,
    node_types: ['document', 'agent', 'agent', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const doc: TypedNode = {
        id: crypto.randomUUID(), type: 'document', position: { x: 30, y: 120 },
        data: { name: 'Source Material', fileName: '', fileType: 'pdf', content: '', size: 0, uploadedAt: new Date().toISOString() },
      } as TypedNode;
      const agent1: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 210, y: 60 },
        data: { name: 'Extractor', model: model, mockResponses: MOCK.extractor, prompt: 'Extract all key facts, statistics, and data points from the document. List them clearly.', mode: 'mock', streaming: false, temperature: 0.1 },
      } as TypedNode;
      const agent2: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 210, y: 180 },
        data: { name: 'Contextualizer', model: model, mockResponses: MOCK.contextualizer, prompt: "Read the original document and identify the broader context and implications. What's the bigger picture?", mode: 'mock', streaming: false, temperature: 0.7 },
      } as TypedNode;
      const synthesizer: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 120 },
        data: { name: 'Synthesizer', model: model, mockResponses: MOCK.synthesizer, prompt: 'Combine the factual analysis and contextual insights above into a comprehensive report. Connect the data to the bigger picture.', mode: 'mock', streaming: true, temperature: 0.5 },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 120 },
        data: { name: 'Final Report', preview: '' },
      } as TypedNode;
      return {
        nodes: [doc, agent1, agent2, synthesizer, result],
        edges: [
          { id: crypto.randomUUID(), source: doc.id, target: agent1.id, markerEnd: { type: MarkerType.ArrowClosed } },
          { id: crypto.randomUUID(), source: doc.id, target: agent2.id, markerEnd: { type: MarkerType.ArrowClosed } },
          { id: crypto.randomUUID(), source: agent1.id, target: synthesizer.id, markerEnd: { type: MarkerType.ArrowClosed } },
          { id: crypto.randomUUID(), source: agent2.id, target: synthesizer.id, markerEnd: { type: MarkerType.ArrowClosed } },
          { id: crypto.randomUUID(), source: synthesizer.id, target: result.id, markerEnd: { type: MarkerType.ArrowClosed } },
        ],
      };
    },
  },
  {
    id: 'keyword-router',
    name: 'Keyword Router',
    description: 'Route a prompt to different agents based on keyword matching.',
    node_count: 6,
    node_types: ['prompt', 'router', 'agent', 'agent', 'result', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const routeWeatherId = crypto.randomUUID();
      const routeTravelId = crypto.randomUUID();
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 132 },
        data: { name: 'User Query', text: 'The weather today is sunny with a high of 75°F and light winds. Perfect conditions for outdoor activities!' },
      } as TypedNode;
      const router: TypedNode = {
        id: crypto.randomUUID(), type: 'router', position: { x: 210, y: 132 },
        data: {
          name: 'Topic Router', strategy: 'keyword',
          routes: [
            { id: routeWeatherId, label: 'Weather Info', condition: { type: 'keyword', keywords: ['weather', 'forecast', 'temperature', 'sunny', 'rain', 'wind'], matchMode: 'any', caseSensitive: false } },
            { id: routeTravelId, label: 'Travel Tips', condition: { type: 'keyword', keywords: ['travel', 'vacation', 'trip', 'hotel', 'flight', 'destination'], matchMode: 'any', caseSensitive: false } },
          ],
          executionState: 'idle',
        },
      } as TypedNode;
      const weatherAgent: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 60 },
        data: { name: 'Weather Agent', model: model, mockResponses: MOCK.weather, prompt: 'Provide a friendly, helpful weather summary and 3 activity recommendations based on the conditions described. Be concise.', mode: 'mock', streaming: true, temperature: 0.5 },
      } as TypedNode;
      const travelAgent: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 204 },
        data: { name: 'Travel Agent', model: model, mockResponses: MOCK.travel, prompt: 'Provide helpful travel tips and 3 destination recommendations based on the travel topic described. Be concise.', mode: 'mock', streaming: true, temperature: 0.5 },
      } as TypedNode;
      const weatherResult: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 60 },
        data: { name: 'Weather Response', preview: '' },
      } as TypedNode;
      const travelResult: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 204 },
        data: { name: 'Travel Response', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, router, weatherAgent, travelAgent, weatherResult, travelResult],
        edges: [
          edge(prompt.id, router.id),
          edge(router.id, weatherAgent.id, { sourceHandle: routeWeatherId }),
          edge(router.id, travelAgent.id, { sourceHandle: routeTravelId }),
          edge(weatherAgent.id, weatherResult.id),
          edge(travelAgent.id, travelResult.id),
        ],
      };
    },
  },
  {
    id: 'llm-judge-router',
    name: 'LLM Judge Router',
    description: 'Use an LLM to evaluate which route to take based on the input content.',
    node_count: 6,
    node_types: ['prompt', 'router', 'agent', 'agent', 'result', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const routeUrgentId = crypto.randomUUID();
      const routeStandardId = crypto.randomUUID();
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 132 },
        data: { name: 'Support Request', text: 'URGENT: My account appears to have been compromised. I see logins from unknown locations and cannot access critical files. This needs immediate attention!' },
      } as TypedNode;
      const router: TypedNode = {
        id: crypto.randomUUID(), type: 'router', position: { x: 210, y: 132 },
        data: {
          name: 'Priority Router', strategy: 'llm-judge', judgeModel: model, judgeMode: 'mock',
          routes: [
            { id: routeUrgentId, label: 'Urgent Issue', condition: { type: 'llm-judge', judgePrompt: 'Is this message describing a security emergency, account compromise, or critical incident that requires immediate attention?' } },
            { id: routeStandardId, label: 'Standard Request', condition: { type: 'llm-judge', judgePrompt: 'Is this a routine support request or general inquiry that can be handled through normal business process?' } },
          ],
          executionState: 'idle',
        },
      } as TypedNode;
      const urgentAgent: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 60 },
        data: { name: 'Urgent Response', model: model, mockResponses: MOCK.urgent, prompt: 'You are an emergency support specialist. Respond to this security incident with immediate action steps. Be direct and reassuring. List 5 specific immediate actions to take.', mode: 'mock', streaming: true, temperature: 0.3 },
      } as TypedNode;
      const standardAgent: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 204 },
        data: { name: 'Standard Response', model: model, mockResponses: MOCK.standard, prompt: 'You are a helpful support agent. Provide a professional, friendly response to this support request. Include expected response time and next steps.', mode: 'mock', streaming: true, temperature: 0.5 },
      } as TypedNode;
      const urgentResult: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 60 },
        data: { name: 'Urgent Response', preview: '' },
      } as TypedNode;
      const standardResult: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 204 },
        data: { name: 'Standard Response', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, router, urgentAgent, standardAgent, urgentResult, standardResult],
        edges: [
          edge(prompt.id, router.id),
          edge(router.id, urgentAgent.id, { sourceHandle: routeUrgentId }),
          edge(router.id, standardAgent.id, { sourceHandle: routeStandardId }),
          edge(urgentAgent.id, urgentResult.id),
          edge(standardAgent.id, standardResult.id),
        ],
      };
    },
  },
  {
    id: 'refine-loop',
    name: 'Refine Loop',
    description: 'Iteratively refine a draft using an LLM agent with a break condition.',
    node_count: 4,
    node_types: ['prompt', 'loop', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 132 },
        data: { name: 'Initial Draft', text: 'Draft product description: A new smartphone with a 5000mAh battery and triple camera system.' },
      } as TypedNode;
      const loop: TypedNode = {
        id: crypto.randomUUID(), type: 'loop', position: { x: 210, y: 132 },
        data: { name: 'Refine Loop', maxIterations: 3, currentIteration: 0, breakCondition: { type: 'keyword', keywords: ['APPROVED'], caseSensitive: true }, executionState: 'idle' },
      } as TypedNode;
      const refiner: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 132 },
        data: { name: 'Copy Refiner', model: model, prompt: 'Review the product description above and improve it to be more compelling and professional. Add specific benefits, emotional appeal, and a clear value proposition. Keep it under 100 words.\n\nReply with the description only: no heading, no notes and no list of what you changed. If the description you were given is already excellent, return it unchanged and put the single word APPROVED on a line of its own at the end.', mode: 'mock', streaming: false, temperature: 0.7,
          // In mock mode: one pass that leaves room to improve, then one the loop accepts
          mockResponses: [
            'Meet the phone that keeps up with you. A 5000mAh battery lasts through a full day of calls, maps and video, and the triple camera system handles wide shots, portraits and close-ups. (Mock draft 1: the benefits are there, but the opening is generic.)',
            'Stop watching your battery. With 5000mAh of power you can stream, navigate and shoot from breakfast to bedtime, and the triple camera system makes every wide shot, portrait and close-up look its best. One phone, a whole day, no compromises. (Mock draft 2.)\n\nAPPROVED',
          ],
        },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 390, y: 276 },
        data: { name: 'Final Description', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, loop, refiner, result],
        edges: [
          edge(prompt.id, loop.id),
          edge(loop.id, refiner.id, { sourceHandle: 'continue' }),
          edge(refiner.id, loop.id),
          edge(loop.id, result.id, { sourceHandle: 'exit' }),
        ],
      };
    },
  },
  {
    id: 'web-search',
    name: 'Web Search Pipeline',
    description: 'Search the web and summarize results with an LLM agent.',
    node_count: 4,
    node_types: ['prompt', 'tool', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 132 },
        data: { name: 'Search Topic', text: 'latest advances in quantum computing 2025' },
      } as TypedNode;
      const webSearch: TypedNode = {
        id: crypto.randomUUID(), type: 'tool', position: { x: 210, y: 132 },
        data: { name: 'Web Search', kind: 'web-search', config: { maxResults: 5 } },
      } as TypedNode;
      const summarizer: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 132 },
        data: { name: 'Summarizer', model: model, mockResponses: MOCK.searchSummary, prompt: 'Summarize the following search results into a concise 3-paragraph report:\n\n{{input}}', mode: 'mock', streaming: true, temperature: 0.4 },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 132 },
        data: { name: 'Research Report', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, webSearch, summarizer, result],
        edges: [edge(prompt.id, webSearch.id), edge(webSearch.id, summarizer.id), edge(summarizer.id, result.id)],
      };
    },
  },
  {
    id: 'code-gen',
    name: 'Code Gen + Execute',
    description: 'Generate JavaScript code with an LLM and run it via WebContainers.',
    node_count: 4,
    node_types: ['prompt', 'agent', 'tool', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 90 },
        data: { name: 'Task', text: 'Write a program that prints the first 15 Fibonacci numbers' },
      } as TypedNode;
      const codeWriter: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 210, y: 90 },
        data: { name: 'Code Writer', model: model, mockResponses: MOCK.fibonacci, prompt: 'Write a JavaScript program for Node.js that accomplishes this task:\n\n{{input}}\n\nWrite the logic yourself, in the program. Use only what is built into Node.js: do not require or import any npm package, and do not call an API, a network service or an AI model.\n\nReturn ONLY the JavaScript code. No markdown code fences, no explanation, just raw executable JavaScript.', mode: 'mock', streaming: true },
      } as TypedNode;
      const runCode: TypedNode = {
        id: crypto.randomUUID(), type: 'tool', position: { x: 390, y: 90 },
        data: { name: 'Run Code', kind: 'code-exec', config: { code: '', timeout: 15 } },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 570, y: 90 },
        data: { name: 'Output', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, codeWriter, runCode, result],
        edges: [edge(prompt.id, codeWriter.id), edge(codeWriter.id, runCode.id), edge(runCode.id, result.id)],
      };
    },
  },
  {
    id: 'api-fetch',
    name: 'API Fetch + Analyze',
    description: 'Fetch data from an HTTP API and analyze it with an LLM agent.',
    node_count: 4,
    node_types: ['prompt', 'tool', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 48 },
        data: { name: 'Instructions', text: 'Analyze the user data from the API and identify any patterns' },
      } as TypedNode;
      const fetchTool: TypedNode = {
        id: crypto.randomUUID(), type: 'tool', position: { x: 30, y: 168 },
        data: { name: 'Fetch Users API', kind: 'http', config: { method: 'GET', url: 'https://jsonplaceholder.typicode.com/users', headers: [] } },
      } as TypedNode;
      const analyst: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 210, y: 108 },
        data: { name: 'Data Analyst', model: model, mockResponses: MOCK.dataAnalysis, prompt: 'You fetched the following JSON data from an API:\n\n{{input}}\n\nAnalyze this data and provide:\n1. A brief summary of what the dataset contains\n2. 2-3 interesting observations or patterns\n3. A short conclusion', mode: 'mock', streaming: true },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 390, y: 108 },
        data: { name: 'Analysis', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, fetchTool, analyst, result],
        edges: [edge(prompt.id, analyst.id), edge(fetchTool.id, analyst.id), edge(analyst.id, result.id)],
      };
    },
  },
  {
    id: 'db-report',
    name: 'DB Query + Report',
    description: 'Run a database query and generate a professional report with an LLM agent.',
    node_count: 3,
    node_types: ['tool', 'agent', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const queryTool: TypedNode = {
        id: crypto.randomUUID(), type: 'tool', position: { x: 30, y: 90 },
        data: { name: 'Query Users', kind: 'database', config: { connectionString: '', query: 'SELECT id, name, email, created_at FROM users ORDER BY created_at DESC LIMIT 10;' } },
      } as TypedNode;
      const reportWriter: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 210, y: 90 },
        data: { name: 'Report Writer', model: model, mockResponses: MOCK.dbReport, prompt: 'You have queried a database and received these results:\n\n{{input}}\n\nWrite a concise professional report summarizing:\n1. What data was returned\n2. Key observations\n3. Any notable patterns', mode: 'mock', streaming: true },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 390, y: 90 },
        data: { name: 'Report', preview: '' },
      } as TypedNode;
      return {
        nodes: [queryTool, reportWriter, result],
        edges: [edge(queryTool.id, reportWriter.id), edge(reportWriter.id, result.id)],
      };
    },
  },
  {
    id: 'research-code',
    name: 'Research & Code Pipeline',
    description: 'Search the web, generate JavaScript based on the results, and run it.',
    node_count: 5,
    node_types: ['prompt', 'tool', 'agent', 'tool', 'result'],
    buildWorkflow: (model = FALLBACK_MODEL) => {
      const prompt: TypedNode = {
        id: crypto.randomUUID(), type: 'prompt', position: { x: 30, y: 90 },
        data: { name: 'Topic', text: 'JavaScript array methods' },
      } as TypedNode;
      const webSearch: TypedNode = {
        id: crypto.randomUUID(), type: 'tool', position: { x: 210, y: 90 },
        data: { name: 'Web Search', kind: 'web-search', config: { maxResults: 5 } },
      } as TypedNode;
      const codeGenerator: TypedNode = {
        id: crypto.randomUUID(), type: 'agent', position: { x: 390, y: 90 },
        data: { name: 'Code Generator', model: model, mockResponses: MOCK.arrayMethods, prompt: 'You are a JavaScript educator. Based on these search results:\n\n{{input}}\n\nWrite a working Node.js program that demonstrates the key concepts found in the search results. The program should:\n- Use console.log() to show examples\n- Be self-contained: use only what is built into Node.js. Do not require or import any npm package, and do not call an API, a network service or an AI model\n- Demonstrate at least 3-4 concepts\n\nReturn ONLY raw JavaScript code. No markdown fences, no explanation.', mode: 'mock', streaming: true },
      } as TypedNode;
      const runCode: TypedNode = {
        id: crypto.randomUUID(), type: 'tool', position: { x: 570, y: 90 },
        data: { name: 'Run Code', kind: 'code-exec', config: { code: '', timeout: 20 } },
      } as TypedNode;
      const result: TypedNode = {
        id: crypto.randomUUID(), type: 'result', position: { x: 750, y: 90 },
        data: { name: 'Output', preview: '' },
      } as TypedNode;
      return {
        nodes: [prompt, webSearch, codeGenerator, runCode, result],
        edges: [
          edge(prompt.id, webSearch.id),
          edge(webSearch.id, codeGenerator.id),
          edge(codeGenerator.id, runCode.id),
          edge(runCode.id, result.id),
        ],
      };
    },
  },
];
