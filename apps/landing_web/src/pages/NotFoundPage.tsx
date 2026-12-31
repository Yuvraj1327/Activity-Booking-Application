import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { usePageMeta } from "@/hooks/usePageMeta";

export default function NotFoundPage() {
  usePageMeta("notFound");
  return (
    <Container className="py-24 text-center sm:py-32">
      <p className="text-sm font-semibold uppercase tracking-widest text-primary">404</p>
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-navy sm:text-5xl">Page not found</h1>
      <p className="mx-auto mt-4 max-w-md text-lg text-muted">
        The page you are looking for does not exist or may have moved.
      </p>
      <ButtonLink to="/" size="lg" className="mt-8">
        Back to home
      </ButtonLink>
    </Container>
  );
}
