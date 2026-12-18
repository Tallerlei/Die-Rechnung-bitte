import { afterEach, describe, expect, it, vi } from 'vitest'
import { listModels, LLM_DEFAULTS, pickDefaultModel, resolveModel } from './llm'

const gemini = { ...LLM_DEFAULTS.gemini, apiKey: 'k' }

afterEach(() => vi.unstubAllGlobals())

describe('live model list', () => {
  it('pages through Gemini models and keeps only text models that support generateContent', async () => {
    const pages = [
      {
        models: [
          { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent', 'countTokens'] },
          { name: 'models/gemini-embedding-002', supportedGenerationMethods: ['embedContent'] },
          { name: 'models/gemini-3.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
        ],
        nextPageToken: 'p2',
      },
      { models: [{ name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] }] },
    ]
    const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) => new Response(JSON.stringify(pages.shift())))
    vi.stubGlobal('fetch', fetchMock)

    expect(await listModels(gemini)).toEqual(['gemini-3.5-flash', 'gemini-3.5-flash-lite'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toContain('pageToken=p2')
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('x-goog-api-key')).toBe('k')
  })

  it('reports provider errors instead of returning an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('API key not valid', { status: 400 })))
    await expect(listModels(gemini)).rejects.toThrow(/HTTP 400: API key not valid/)
  })
})

describe('model selection', () => {
  it('picks the newest stable flash-lite (Gemini) or mini (OpenAI) model', () => {
    const geminiModels = [
      'gemini-2.5-flash',
      'gemini-3-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite-preview-11-2026',
      'gemini-4-flash-lite-preview',
      'gemini-3.5-pro',
    ]
    expect(pickDefaultModel(geminiModels, 'gemini')).toBe('gemini-3.5-flash-lite')
    expect(pickDefaultModel(['gpt-4o-mini', 'gpt-5-mini', 'gpt-5-mini-2026-08-07', 'gpt-5'], 'openai')).toBe('gpt-5-mini')
    expect(pickDefaultModel(['llama-3.3-70b-versatile'], 'openai')).toBe('llama-3.3-70b-versatile')
  })

  it('keeps a still-offered model and replaces a retired one', () => {
    const live = ['gemini-3.5-flash', 'gemini-3.5-flash-lite']
    expect(resolveModel('gemini-3.5-flash', live, 'gemini')).toBe('gemini-3.5-flash')
    expect(resolveModel('gemini-2.5-flash', live, 'gemini')).toBe('gemini-3.5-flash-lite')
    expect(resolveModel('gemini-2.5-flash', [], 'gemini')).toBe('gemini-2.5-flash')
  })
})
