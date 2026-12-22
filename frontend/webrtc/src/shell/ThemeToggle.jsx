import { useTheme } from "../design/theme.jsx";
import { Icon } from "./Icon.jsx";

const options = [["light", "Light", "sun"], ["dark", "Dark", "moon"], ["auto", "Auto", "auto"]];

export default function ThemeToggle({ iconsOnly = false }) {
  const { mode, setMode } = useTheme();
  return <div className={"ad-theme" + (iconsOnly ? " ad-theme--icons" : "")} role="group" aria-label="Theme">
    {options.map(([value, label, icon]) => <button key={value} type="button" aria-pressed={mode === value} aria-label={iconsOnly ? label : undefined} title={label} onClick={() => setMode(value)}>
      <Icon name={icon} /><span>{label}</span>
    </button>)}
  </div>;
}
