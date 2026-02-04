# Oink

A zero-runtime CSS-in-JS library. Write CSS in your JS/TS files, get unique class names at build time.

## Features

- **Zero runtime** - All CSS is extracted at build time, no runtime overhead
- **Two APIs** - `oink` for single classes, `oinkz` for CSS-modules-like multi-class stylesheets
- **Type safety** - TypeScript plugin provides autocomplete and validates class name access
- **Build validation** - Invalid class references fail the build
- **ESLint plugin** - Catches dynamic usage that can't be statically analyzed

## Packages

| Package | Description |
|---------|-------------|
| `oink` | Core library with `oink` and `oinkz` functions |
| `vite-plugin-oink` | Vite plugin for build-time CSS extraction |
| `typescript-plugin-oink` | TypeScript language service plugin for IDE support |
| `eslint-plugin-oink` | ESLint rules for oink usage |

## Usage

### `oink` - Single class styles

```tsx
import { oink } from 'oink'

const button = oink`
  padding: 0.5rem 1rem;
  background: blue;
  color: white;

  :hover {
    background: darkblue;
  }
`

const MyButton = () => <button className={button}>Click me</button>
```

### `oinkz` - Multi-class stylesheets (CSS modules style)

```tsx
import { oinkz } from 'oink'

const styles = oinkz`
  .container {
    max-width: 800px;
    margin: 0 auto;
  }

  .title {
    font-size: 2rem;
    color: #333;
  }

  .title:hover {
    color: blue;
  }
`

const MyPage = () => (
  <div className={styles.container}>
    <h1 className={styles.title}>Hello</h1>
  </div>
)
```

Only top-level simple class selectors (`.container`, `.title`) are exported. Compound selectors (`.foo.bar`) and descendant selectors (`.foo .bar`) style elements but aren't exported as properties.

### Global styles in `oinkz`

`oinkz` passes through global styles like `:root`, `@keyframes`, and `@font-face` unchanged:

```tsx
const styles = oinkz`
  :root {
    --primary: blue;
  }

  @keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .container {
    color: var(--primary);
    animation: fadeIn 0.3s;
  }
`
```

Only class selectors are transformed and exported - everything else is output as-is.

## Setup

### 1. Install packages

```bash
bun add oink
bun add -D vite-plugin-oink typescript-plugin-oink eslint-plugin-oink
```

### 2. Configure Vite

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { oinkPlugin } from 'vite-plugin-oink'

export default defineConfig({
  plugins: [oinkPlugin()],
})
```

#### Plugin Options

```ts
oinkPlugin({
  // Inline class names at usage sites and remove intermediate variables
  // - true: Always inline
  // - false: Never inline
  // - 'production': Only inline in production builds (default)
  inline: 'production',
})
```

### 3. Add CSS marker

Add `@oink;` in your CSS file where generated styles should be inserted:

```css
/* styles.css */
body {
  font-family: sans-serif;
}

@oink;
```

### 4. Configure TypeScript plugin (optional, for IDE support)

```json
// tsconfig.json
{
  "compilerOptions": {
    "plugins": [
      { "name": "typescript-plugin-oink" }
    ]
  }
}
```

Then in VS Code: `Cmd+Shift+P` → "TypeScript: Select TypeScript Version" → "Use Workspace Version"

### 5. Configure ESLint (optional)

```js
// eslint.config.js
import oinkPlugin from 'eslint-plugin-oink'

export default [
  {
    plugins: { oink: oinkPlugin },
    rules: {
      'oink/no-dynamic-oink': 'error',
    },
  },
]
```

## How it works

1. **Build time**: The Vite plugin parses your JS/TS/JSX/TSX files
2. **Extraction**: Finds all `oink` and `oinkz` tagged templates
3. **Transformation**: Replaces them with generated class name strings/objects
4. **Constant propagation**: In production, inlines values and removes intermediate variables
5. **CSS output**: Collects all CSS and inserts it at the `@oink;` marker

Before build:
```tsx
const btn = oink`color: red;`
<div className={btn}>
```

After build (production):
```tsx
<div className="o_a1b2c3">
```

In dev mode, variables are preserved for easier debugging:
```tsx
const btn = "btn_a1b2c3"
<div className={btn}>
```

## Type Safety

The TypeScript plugin provides:

- **Autocomplete**: Type `styles.` and get suggestions for available class names
- **Error checking**: Access `styles.nonexistent` and get an error in your IDE
- **Hover info**: See which classes are available on hover

The Vite plugin also validates at build time - accessing a non-existent class fails the build with a clear error message.

## Development

```bash
# Install dependencies
bun install

# Run demo
cd packages/demo && bun run dev

# Build all packages
bun run build
```
