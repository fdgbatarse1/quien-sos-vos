import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { answerFromPortraits, classify, exactTrait, catalog } from '../supabase/functions/turn/index.ts'

const items = readFileSync(new URL('./questions.txt', import.meta.url), 'utf8').trim().split(/\r?\n/)
  .map(line => line.split(' | '))

test('57 representative questions provide a catalog hint', () => {
  assert.equal(items.length, 57)
  for (const [trait, question] of items) {
    assert.equal(exactTrait(question), trait, question)
  }
})

test('extra details, combinations and negatives never fall through as exact matches', () => {
  for (const text of ['¿Usa lentes rojos?', '¿No usa lentes?', '¿Tiene bigote y barba?', '¿Usa gorra o lentes?',
    '¿Tiene barba corta?', '¿Tiene pelo azul?', '¿Lleva un collar de oro?', '¿Tiene dientes?', '¿Es dev?']) {
    assert.equal(exactTrait(text), null, text)
  }
})

test('casual wording and redundant synonyms keep a single meaning', () => {
  assert.equal(exactTrait('Mirá, ¿por casualidad usa lentes o gafas?'), 'glasses')
  assert.equal(exactTrait('¿Será que tiene piel clara?'), 'light_skin')
  assert.equal(exactTrait('¿Es una mujer?'), 'feminine_presentation')
})

test('free wording uses pgvector candidates and validates the model output', async t => {
  const calls = []
  const rpc = (name, args) => {
    calls.push(name)
    return Promise.resolve({ data: [{ trait: 'smiling' }, { trait: 'teeth' }], error: null })
  }
  let modelAnswer = 'smiling'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    if (url.endsWith('/embeddings')) {
      assert.equal(body.model, 'text-embedding-3-small')
      assert.equal(body.dimensions, 256)
      return Response.json({ data: [{ embedding: Array(256).fill(0.1) }] })
    }
    assert.equal(body.model, 'gpt-4o-mini')
    return Response.json({ choices: [{ message: { content: JSON.stringify({ trait: modelAnswer }) } }] })
  })
  assert.equal(await classify('¿Tiene una sonrisa en el rostro?', 'testing', rpc), 'smiling')
  assert.equal(await classify('¿Usa lentes y está sonriendo?', 'testing', rpc), null)
  assert.equal(await classify('¿De qué color es la ropa?', 'testing', rpc), null)
  modelAnswer = 'glasses'
  assert.equal(await classify('¿Usa lentes?', 'testing', rpc), 'glasses')
  modelAnswer = 'nonexistent'
  assert.equal(await classify('¿Tiene una sonrisa en el rostro?', 'testing', rpc), null)
  assert.deepEqual(calls, ['find_question_traits', 'find_question_traits'])
})

test('catalog covers every reviewed question', () =>
  assert.deepEqual(new Set(items.map(([trait]) => trait)), new Set(Object.keys(catalog))))

test('open questions send each photo to OpenAI and keep unknown answers', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.includes('/portraits/')) return new Response('jpg', { headers: { 'Content-Type': 'image/jpeg' } })
    assert.match(url, /chat\/completions$/)
    const images = JSON.parse(options.body).messages[1].content.filter(item => item.type === 'image_url')
    assert.equal(images.length, 3)
    return Response.json({ choices: [{ message: { content: '{"answers":{"1":" Azul ","2":null,"3":"verde"}}' } }] })
  })
  const portraits = ['a','b','c'].map(id => ({ id, portrait: id + '.jpg' }))
  assert.deepEqual(await answerFromPortraits('¿De qué color es la ropa?', portraits, 'testing'), {
    a: 'azul', b: null, c: 'verde'
  })
})
