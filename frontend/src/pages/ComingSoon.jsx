import { Link } from "react-router-dom";

export default function ComingSoon({ name }) {
  return (
    <section className="container section" style={{ textAlign: "center" }}>
      <p className="eyebrow" style={{ justifyContent: "center" }}>In progress</p>
      <h1 className="h-2" style={{ textTransform: "capitalize" }}>{name}</h1>
      <p className="lead" style={{ margin: "1rem auto 2rem" }}>This page is next in the build.</p>
      <Link to="/" className="btn btn-primary">Back to home</Link>
    </section>
  );
}