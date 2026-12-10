# paycheck-demo-app

A tiny library that exists so PayCheck has something real to verify.

The job: implement `slugify()` in `src/slugify.js` so every test in `test/` passes.

```js
slugify("Hello, World!"); // "hello-world"
slugify("Crème brûlée");  // "creme-brulee"
```

This repository holds four commits on purpose. They are test fixtures, not real work:

| Branch       | What it contains                                             |
| ------------ | ------------------------------------------------------------ |
| `main`       | The starting point: tests that fail, a stub that throws      |
| `solution`   | A genuine implementation using Unicode normalization         |
| `hardcoded`  | Passes the tests by special-casing the test inputs           |
| `tamper`     | Passes by deleting the accent tests and leaving them unfixed |

Run the tests with `npm test`. Needs Node 20 or later.
