# 4bricks website

A static site with no build step. GitHub Pages serves it as it is.

- `index.html`: the homepage
- `chat.html`: the chat page. Its code is in `chat/`
- `chat/reply.js`: where replies come from. While `ENDPOINT` is empty the page gives a few built-in answers. To connect a model, set `ENDPOINT` to a server that speaks the OpenAI chat format (vLLM, llama.cpp and others). That server has to allow requests from this site (CORS). Everything here is public, so never put a secret key in it.
- `chat/vendor/`: marked, DOMPurify and highlight.js

Chats are saved in the visitor's browser only.
