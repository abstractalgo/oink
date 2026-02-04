import clsx from "clsx";
import { oink, oinkz } from "oink";

const container = oink`
  max-width: 800px;
  margin: 0 auto;
`;

const title = oink`
  font-size: 2.5rem;
  color: #333;
  margin-bottom: 2rem;
`;

const card = oink`
  background: white;
  border-radius: 8px;
  padding: 1.5rem;
  margin-bottom: 1rem;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  transition: transform 0.2s, box-shadow 0.2s;

  :hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  }
`;

const cardTitle = oink`
  font-size: 1.25rem;
  color: grey;
  margin-bottom: 0.5rem;
`;

const cardText = oink`
  color: #666;
  line-height: 1.6;
`;

const button = oink`
  display: inline-block;
  padding: 0.75rem 1.5rem;
  background: #0066cc;
  color: white;
  border: none;
  border-radius: 4px;
  font-size: 1rem;
  cursor: pointer;
  transition: background 0.2s;

  :hover {
    background: #0052a3;
  }

  :active {
    background: #004080;
  }
`;

const badge = oink`
  display: inline-block;
  padding: 0.25rem 0.75rem;
  background: #e8f4fd;
  color: #0066cc;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 500;
`;

// Example using oinkz`` for CSS-modules-like syntax
// Class references like .alert.success get their names replaced
const alertStyles = oinkz`
  .alert {
    padding: 1rem;
    border-radius: 8px;
    margin-bottom: 1rem;
  }

  .success {
    background: #d4edda;
    color: #155724;
    border: 1px solid #c3e6cb;
  }

  .warning {
    background: #fff3cd;
    color: #856404;
    border: 1px solid #ffeeba;
  }

  .error {
    background: #f8d7da;
    color: #721c24;
    border: 1px solid #f5c6cb;
  }

  /* Compound selector - both classes get replaced with generated names */
  .alert.success {
    font-weight: bold;
  }

  .alert.error {
    text-decoration: underline;
  }
`;

const myStyle = oinkz`
  :root {
    --my-color: red;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.1; }
  }

  .red {
    color: var(--my-color);
  }
  .meep {
    font-weight: 900;
  }
  .animated {
    animation: pulse 2s infinite;
  }
  .red.active {
    border: 1px solid red;
  }
  .red .sub {
    color: blue;
  }
`;

export default function App() {
  return (
    <div className={container}>
      <div>
        <div className={myStyle.red}>red</div>
        <div className={myStyle.animated}>anim</div>
        <div className={clsx(myStyle.red, "active")}>red active</div>
        <div className={clsx(myStyle.red, myStyle.meep)}>red meep</div>
        <div className={myStyle.red}>
          red
          <div className="sub">sub should be blue</div>
        </div>
        <hr />
        <div
          className={clsx(
            "text-green-500",
            oinkz`
            @keyframes scroll {
              from {
                transform: translateX(100%);
              }
              to {
                transform: translateX(-100%);
              }
            }
        `,
          )}
        >
          <div
            className="whitespace-nowrap overflow-hidden block border border-red-500"
            style={{
              animation: "scroll 10s linear infinite",
            }}
          >
            <span style={{ display: "inline-block", paddingLeft: "100%" }}>
              Stock A: $100 ↑ | Stock B: $200 ↓ | Stock C: $150 →
            </span>
          </div>
        </div>
      </div>
      <h1 className={title}>Oink Demo</h1>

      <div className={card}>
        <h2 className={cardTitle}>Interactive Card</h2>
        <p className={cardText}>
          This card has hover effects! Move your mouse over it to see the
          transform and shadow changes. All styling is written inline using
          oink`` and extracted at build time.
        </p>
      </div>

      <div className={card}>
        <h2 className={cardTitle}>Buttons with States</h2>
        <p className={cardText} style={{ marginBottom: "1rem" }}>
          Buttons with hover and active states:
        </p>
        <button className={button}>Click Me</button>
      </div>

      <div className={card}>
        <h2 className={cardTitle}>Badges</h2>
        <p className={cardText} style={{ marginBottom: "1rem" }}>
          Simple badge component:
        </p>
        <span className={badge}>New</span>{" "}
        <span className={badge}>Featured</span>{" "}
        <span className={badge}>Popular</span>
      </div>

      <div className={card}>
        <h2 className={cardTitle}>Alerts (using oinkz)</h2>
        <p className={cardText} style={{ marginBottom: "1rem" }}>
          CSS-modules-like syntax with oinkz``:
        </p>
        <div className={`${alertStyles.alert} ${alertStyles.success}`}>
          Success! Your changes have been saved.
        </div>
        <div className={`${alertStyles.alert} ${alertStyles.warning}`}>
          Warning: This action cannot be undone.
        </div>
        <div className={`${alertStyles.alert} ${alertStyles.error}`}>
          Error: Something went wrong.
        </div>
      </div>
    </div>
  );
}
