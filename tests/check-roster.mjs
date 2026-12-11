import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'
import { exactTrait } from '../supabase/functions/turn/index.ts'

// npm ci --prefix tests && npm run roster --prefix tests -- /path/to/real/manifest.json
const source = process.argv[2]
if (!source) throw new Error('Pasá el manifest.json de los retratos revisados.')
const cards = JSON.parse(readFileSync(source, 'utf8'))
if (!cards.length) throw new Error('No hay retratos para probar.')
assert.equal(new Set(cards.map(card => card.portrait)).size, cards.length)
const items = readFileSync(new URL('./questions.txt', import.meta.url), 'utf8').trim().split(/\r?\n/)
  .map(line => line.split(' | '))
const db = new PGlite({ extensions: { vector } })
let passed = 0, rejected = 0
const host = crypto.randomUUID(), guest = crypto.randomUUID()
try {
  // Stub only Supabase infrastructure. Load all game SQL files without changing their contents.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create function auth.uid() returns uuid language sql as
      'select nullif(current_setting(''test.uid'',true),'''')::uuid';
    create schema extensions; create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean);
    create publication supabase_realtime;
  `)
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, dir), 'utf8'))
  }
  await db.exec('set role service_role; select turn,revision from public.game_rooms where code = \'QA\'; reset role')
  const embedding = JSON.stringify(Array.from({length:256}, (_, i) => i === 0 ? 1 : 0))
  await db.query('select public.seed_question_traits($1)', [JSON.stringify([{trait:'glasses', embedding:JSON.parse(embedding)}])])
  const { rows: neighbors } = await db.query('select * from public.find_question_traits($1)', [embedding])
  assert.equal(neighbors[0].trait, 'glasses')

  const {rows: [room]} = await db.query('select set_config($1,$2,false)', ['test.uid',host])
  assert.ok(room)
  const {rows: [made]} = await db.query('select public.open_game_room() as code')
  const code = made.code
  await db.query('select set_config($1,$2,false)', ['test.uid',guest])
  await db.query('select public.join_game_room($1)', [code])
  const outsider = crypto.randomUUID()
  await db.query('select set_config($1,$2,false)', ['test.uid',outsider])
  await assert.rejects(db.query('select public.join_game_room($1)', [code]), /ya tiene dos jugadores/)
  await assert.rejects(db.query('select public.match_view($1)', [code]), /No pertenecés/)
  await db.query('select set_config($1,$2,false)', ['test.uid',guest])
  for (const [i, card] of cards.entries()) {
    card.id = crypto.randomUUID()
    card.fixed ??= i < 7
    await db.query('insert into game_private.cards(id,name,portrait,traits,fixed) values($1,$2,$3,$4,$5)',
      [card.id, card.name || card.source, card.portrait, JSON.stringify(card.traits), card.fixed])
  }

  await db.exec(readFileSync(new URL('202612100006_distinguish_portraits.sql', dir), 'utf8'))
  await db.exec(readFileSync(new URL('202612100007_photo_appearance.sql', dir), 'utf8'))
  const { rows: tagged } = await db.query('select id,traits from game_private.cards')
  const traitsOf = new Map(tagged.map(card => [card.id, card.traits]))
  for (const card of cards) card.traits = traitsOf.get(card.id)
  if (cards.length >= 24) {
    const completeTraits = [...new Set(items.map(([trait]) => trait))]
      .filter(trait => cards.every(card => typeof card.traits[trait] === 'boolean'))
    const signatures = new Set(cards.map(card => completeTraits.map(trait => Number(card.traits[trait])).join('')))
    assert.equal(signatures.size, cards.length, 'Dos retratos no se pueden distinguir con las preguntas disponibles.')
    await db.query('select public.start_match($1)', [code])
    const {rows: [view]} = await db.query('select public.match_view($1) as state', [code])
    assert.equal(view.state.cards.length, 24)
    const fixed = cards.filter(card => card.fixed)
    assert.equal(fixed.length, 7)
    for (const card of fixed) assert.ok(view.state.cards.some(item => item.id === card.id))
    await db.query('delete from game_private.matches where room=$1', [code])
  }

  const deck = cards.map(card => card.id)
  await db.query(`insert into game_private.matches(room,deck,host_secret,guest_secret,host_left,guest_left)
    values($1,$2,$3,$4,$2,$2)`,[code,deck,deck[0],deck[1] || deck[0]])
  await db.exec('begin')
  for (const target of cards) {
    await db.query('update game_private.matches set guest_secret=$1 where room=$2', [target.id,code])
    await db.query('update public.game_rooms set turn=$1,revision=10 where code=$2', [host,code])
    for (const [trait, question] of items) {
      assert.equal(exactTrait(question), trait)
      const result = target.traits[trait]
      const partial = ['light_skin','medium_skin','dark_skin','feminine_presentation','masculine_presentation'].includes(trait)
      const known = typeof result === 'boolean' && (partial || cards.every(card => typeof card.traits[trait] === 'boolean'))
      const expected = cards.filter(card => card.traits[trait] === result || (partial && card.traits[trait] == null))
        .map(card => card.id).sort()
      const valid = known && expected.length > 0 && expected.length < cards.length
      await db.exec('savepoint before_turn')
      let error
      try {
        await db.query('select public.play_turn($1,$2,10,$3,$4,null)', [code,host,question,trait])
      } catch (caught) { error = caught }
      if (valid) {
        assert.ifError(error)
        const {rows:[row]} = await db.query('select host_left,history,winner from game_private.matches where room=$1',[code])
        assert.deepEqual(row.host_left.sort(), expected)
        assert.ok(row.host_left.includes(target.id))
        assert.equal(row.history.at(-1).answer, result)
        assert.equal(row.winner, expected.length === 1 ? host : null)
        assert.equal(row.history.at(-1).autoGuess, expected.length === 1 ? (target.name || target.source) : undefined)
        assert.equal(row.history.at(-1).removed, cards.length - expected.length)
        passed++
      } else {
        assert.match(error?.message ?? '', /no est. confirmado|no distingue/)
        rejected++
      }
      await db.exec('rollback to savepoint before_turn; release savepoint before_turn;')
    }
  }
  // A visual answer keeps an unreadable photo, and can win on a later question.
  await db.exec('savepoint visual_trial')
  await db.query('update public.game_rooms set turn=$1,revision=10 where code=$2', [host,code])
  await db.query('update game_private.matches set guest_secret=$1,host_left=$2 where room=$3',
    [deck[0], deck.slice(0,3), code])
  const {rows: visible} = await db.query('select * from public.question_portraits($1,$2,10)', [code,host])
  assert.deepEqual(visible.map(card=>card.id).sort(), deck.slice(0,3).sort())
  await db.query('select public.resolve_turn($1,$2,10,$3,null,null,$4)', [
    code,host,'¿De qué color es la ropa?',JSON.stringify({[deck[0]]:'azul',[deck[1]]:null,[deck[2]]:'verde'})
  ])
  const {rows:[visualTurn]} = await db.query('select host_left,history,winner from game_private.matches where room=$1',[code])
  assert.deepEqual(visualTurn.host_left.sort(), deck.slice(0,2).sort())
  assert.equal(visualTurn.winner,null)
  assert.equal(visualTurn.history.at(-1).visualAnswer,'azul')
  await db.exec('rollback to savepoint visual_trial; release savepoint visual_trial')
  // Reproduce the last step of a match using two real portraits with different traits.
  const pair = items.map(([trait, question]) => ({
    trait, question,
    withTrait: cards.find(card => card.traits[trait] === true),
    withoutTrait: cards.find(card => card.traits[trait] === false)
  })).find(pair => pair.withTrait && pair.withoutTrait)
  assert.ok(pair, 'Se necesitan dos retratos que se distingan por un rasgo.')
  const { trait, question, withTrait, withoutTrait } = pair
  await db.query('update public.game_rooms set turn=$1,revision=10 where code=$2', [host,code])
  await db.query('update game_private.matches set guest_secret=$1,host_left=$2 where room=$3',
    [withTrait.id, [withTrait.id, withoutTrait.id], code])
  await db.query('select public.play_turn($1,$2,10,$3,$4,null)', [code,host,question,trait])
  const { rows: [finish] } = await db.query('select winner,host_left,history from game_private.matches where room=$1', [code])
  assert.equal(finish.winner, host)
  assert.deepEqual(finish.host_left, [withTrait.id])
  assert.equal(finish.history.at(-1).autoGuess, withTrait.name || withTrait.source)
  const {rows: [roomAfterWin]} = await db.query('select revision from public.game_rooms where code=$1',[code])
  await db.exec('savepoint after_win')
  await assert.rejects(db.query('select public.play_turn($1,$2,$3,$4,$5,null)',
    [code,guest,roomAfterWin.revision,question,trait]), /La partida terminó/)
  await db.exec('rollback to savepoint after_win; release savepoint after_win;')
  await db.exec('rollback')
  assert.ok(passed > 0, 'Ninguna pregunta separa la pool; revisá los rasgos antes de publicarla.')
  console.log(JSON.stringify({portraits:cards.length, questions:items.length, scenarios:passed+rejected,
    validTurns:passed, expectedRejections:rejected, unexpectedResults:0}))
} finally {
  await db.close()
}
