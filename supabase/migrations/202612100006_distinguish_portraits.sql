-- Flags refer to the active portrait, not the person. Leave future portraits unclassified.
update game_private.cards as card
set traits = card.traits || jsonb_build_object('black_and_white', reviewed.mono, 'green_top', reviewed.green)
from (values
  ('7ce7626a31d13bed.jpg', false, false),
  ('163852a7e85fa7f9.jpg', false, false),
  ('bc927b062caa2cc9.jpg', false, false),
  ('4c07f0156cb4f41e.jpg', true, false),
  ('097ffb100ab65c11.jpg', false, false),
  ('120f728dae872442.jpg', false, false),
  ('6038429f1c910b89.jpg', false, true),
  ('e88e738406d0a0c6.jpg', false, false),
  ('ea6a333028c30bd4.jpg', false, false),
  ('54ed8fb2576c537e.jpg', false, false),
  ('9641ccf77e3525b0.jpg', false, false),
  ('0162508c1c67a714.jpg', false, false),
  ('f196f5e683898f65.jpg', false, false),
  ('c78592eda47e4d56.jpg', false, false),
  ('a789abd1b531803b.jpg', false, false),
  ('6d13bdc5b0ebf74e.jpg', false, false),
  ('593bd8b992aac286.jpg', false, false),
  ('32f861b7f7e9fbbe.jpg', false, false),
  ('89908f68559d7950.jpg', false, false),
  ('5f8a01c3d0cdd7e0.jpg', true, false),
  ('c856e16d20142d6e.jpg', true, false),
  ('740559f60b5ff8e9.jpg', false, false),
  ('1c998dbdddfb6c1e.jpg', false, false),
  ('cee8894c6c6f7fe6.jpg', false, false),
  ('ce35f4761c3e6072.jpg', false, false),
  ('9fea664969d53bba.jpg', false, false),
  ('908357658e2b24f5.jpg', false, false),
  ('bdc5cb4bb60cf0e0.jpg', false, false)
) as reviewed(portrait, mono, green)
where card.portrait = reviewed.portrait;
