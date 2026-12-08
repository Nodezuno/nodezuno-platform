import Link from "next/link";
import {
  securityCapabilityRegistry,
  securityCapabilityMaturityLabels,
} from "@/lib/security-capability-registry";
import styles from "./ecosystem-capability-register.module.css";

const maturityOrder = [
  "validated_expertise",
  "implemented_tooling",
  "experimental",
  "planned",
] as const;

export function EcosystemCapabilityRegister() {
  return (
    <section className={styles.register} aria-label="Web3 ecosystem security coverage">
      <div className={styles.summary}>
        {maturityOrder.map((maturity) => {
          const count = securityCapabilityRegistry.filter((item) => item.maturity === maturity).length;
          return (
            <div key={maturity}>
              <strong>{count}</strong>
              <span>{securityCapabilityMaturityLabels[maturity]}</span>
            </div>
          );
        })}
      </div>
      <ul className={styles.list}>
        {securityCapabilityRegistry.map((ecosystem) => (
          <li key={ecosystem.slug}>
            <Link href={`/ecosystems/${ecosystem.slug}`}>
              <span className={styles.name}>{ecosystem.name}</span>
              <span className={styles.detail}>{ecosystem.family} · {ecosystem.languageScope}</span>
              <span className={styles.status}>{securityCapabilityMaturityLabels[ecosystem.maturity]}</span>
              <span className={styles.arrow} aria-hidden="true">↗</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
