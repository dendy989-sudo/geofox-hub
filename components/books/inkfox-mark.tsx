import styles from "./inkfox-mark.module.css";

export function InkfoxMark({ size = 52 }: { size?: number }) {
  return (
    <span className={styles.mark} style={{ width: size, height: size }} aria-hidden="true">
      <span className={styles.book} />
      <span className={styles.leftPage} />
      <span className={styles.rightPage} />
      <span className={styles.eye} />
      <span className={`${styles.eye} ${styles.rightEye}`} />
      <span className={styles.spark} />
    </span>
  );
}
