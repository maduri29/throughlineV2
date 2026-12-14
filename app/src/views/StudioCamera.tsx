import "./studio-camera.css";

export default function StudioCamera() {
  return (
    <div
      className="studio-camera"
      aria-hidden="true"
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const el = event.currentTarget;
        const rect = el.getBoundingClientRect();
        el.style.setProperty(
          "--tilt",
          `${((event.clientX - rect.left) / rect.width) * 20 - 10}deg`,
        );
        el.style.setProperty("--lift", `${((event.clientY - rect.top) / rect.height) * 24 - 12}px`);
      }}
      onPointerLeave={({ currentTarget }) => {
        currentTarget.style.removeProperty("--tilt");
        currentTarget.style.removeProperty("--lift");
      }}
    />
  );
}
