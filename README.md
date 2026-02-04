We are building a library `oink` - it's a library for styling that exposes a single utility function `oink(style: string): string` that takes in the CSS as a string, and returns a unique, generated class name.

Example:

```tsx
import { oink } from 'oink'

const MyComp: FC = () => {
  return <div className={oink(`
    color: black;

    :hover {
      color: blue;
    }
  `)}></div>
}
```

Every invocation of `oink()` creates a new, globally unique class name.

The system outputs CSS during build time and has no runtime implications whatsoever. It's very similar to CSS modules in that regard. All the invocations of `oink` are removed from the JS source code and swapped with class names.

The generated class names and CSS are collected and inserted at the `@oink;` marker in your CSS file:

```css
/* styles.css */
body {
  font-family: sans-serif;
}

@oink;
```

In some ways, this works similar to CSS modules - it creates unique class names, but the difference is that styling is provided within JS/TS files instead of CSS module files, so that a developer can write CSS and JS/JSX in the same file. And similar to CSS modules, the styling is extracted and analyzed, converted into generated class names, and removed.

The only build system with which this system is supposed to work is Vite. So write also a Vite plugin that allows `oink` to work.

To break it down what we are building:
- a library that exposes a function `oink(style: string): string` that takes CSS and during build will be converted into a global class name
- a Vite plugin that makes the library work with JS, TS, JSX and TSX
- this Vite plugin finds all invocations, collects all styling and generates unique class names, and puts class names instead of invocations
- full collected CSS code is inserted at the `@oink;` marker in CSS files

