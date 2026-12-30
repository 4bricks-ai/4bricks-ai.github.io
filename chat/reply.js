/* Where replies come from. This is the only file to change when a 4bricks model is ready.

   Set ENDPOINT to a server that speaks the OpenAI chat format, such as vLLM or llama.cpp:
     const ENDPOINT = 'https://your-server.example/v1/chat/completions';
   Everything in this file is public, so never put a secret key here.

   While ENDPOINT is empty, the page gives the built-in answers below and says that no AI is connected. */
{
  const ENDPOINT = '';
  const MODEL = '';

  const LINK = '[huggingface.co/4bricks](https://huggingface.co/4bricks)';
  const scratch = `Training from scratch means the model starts as random numbers and learns everything during training.

| | From scratch | Fine-tuning |
|---|---|---|
| **Starts from** | Random weights | A model somebody else trained |
| **What gets trained** | Everything | An extra layer of work on top |
| **Cost** | High | Much lower |

4bricks trains from scratch, with no borrowed weights.`;

  const stages = `A model goes through four stages:

1. **Data.** The examples it learns from are collected, cleaned and stripped of duplicates.
2. **Architecture.** This is the shape of the network: how many layers it has, how wide they are and how they connect.
3. **Training.** The model makes a guess, measures how wrong it was and adjusts, over and over.
4. **Testing.** It is tried on examples it has never seen, to find out what it really learned.`;

  const loop = `This is about the smallest model you can train from scratch. It has two weights, starts them at random, and learns the rule \`y = 3x + 2\` from examples.

\`\`\`python
import random

w, b = random.random(), random.random()      # start from random weights
data = [(x, 3 * x + 2) for x in range(-5, 6)]

for step in range(500):
    for x, y in data:
        error = (w * x + b) - y              # how wrong was the guess?
        w -= 0.01 * error * x                # adjust each weight a little
        b -= 0.01 * error

print(round(w, 2), round(b, 2))              # 3.0 2.0
\`\`\`

A language model learns the same way, with many more weights and with text in place of numbers.`;

  const models = `No 4bricks model is released yet, so there is nothing to download today.

When the first one comes out, it will be at ${LINK}. You can follow the page there to hear about it.`;

  const about = `4bricks is a nonprofit that trains its own AI models from scratch. None are released yet. When one is, it will be at ${LINK}.`;

  const BUILT_IN = [
    [/^(what does|what is|what's|explain) (training )?["“]?from scratch["”]?( mean)?$|^(from scratch|fine-?tuning) (vs\.?|or|versus) /i, scratch],
    [/^how (is|are) (a |an )?(ai )?models? (trained|made|built)$|^what goes into a model$/i, stages],
    [/^show me a (tiny |small |simple )?training loop$/i, loop],
    [/^(which|what) (4bricks )?models (are|is) (released|available|out)( yet)?$|^(is|are) (there )?(any |a )?(4bricks )?models? (released|available|out)( yet)?$|^when .*(4bricks|first) .*model.*$/i, models],
    [/^(what|who) (is|are) (4bricks|you)$|^tell me about 4bricks$/i, about],
  ];
  const fallback = `I can’t answer that yet. 4bricks hasn’t released a model, so there’s no AI behind this page, only a few built-in answers.

You can ask me:

- What does “from scratch” mean?
- How is a model trained?
- Show me a tiny training loop
- Which models are released?`;

  const pause = (ms, signal) => new Promise((ok, no) => {
    const stop = () => { clearTimeout(t); no(new DOMException('Stopped', 'AbortError')); };
    const t = setTimeout(() => { signal.removeEventListener('abort', stop); ok(); }, ms);
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
  });

  async function* builtIn(messages, signal) {
    const asked = messages.at(-1).content.trim().replace(/[?.!\s]+$/, '');
    const answer = (BUILT_IN.find(([test]) => test.test(asked)) || [0, fallback])[1];
    await pause(1400, signal);
    for (const piece of answer.match(/\s*\S+/g)) { yield piece; await pause(18, signal); }
  }

  async function* fromServer(messages, signal) {
    const res = await fetch(ENDPOINT, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(MODEL && { model: MODEL }), messages, stream: true }),
    });
    if (!res.ok) throw new Error(`The model server answered with an error (${res.status}).`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      const lines = (rest + (done ? '\n' : value)).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        const text = JSON.parse(data).choices?.[0]?.delta?.content;
        if (text) yield text;
      }
      if (done) return;
    }
  }

  // messages: [{ role: 'user' | 'assistant', content }]. Yields the reply piece by piece.
  window.Replies = { connected: !!ENDPOINT, stream: (messages, signal) => (ENDPOINT ? fromServer : builtIn)(messages, signal) };
}
