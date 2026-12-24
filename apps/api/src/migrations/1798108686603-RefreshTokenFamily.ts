import { MigrationInterface, QueryRunner } from 'typeorm';

export class RefreshTokenFamily1798108686603 implements MigrationInterface {
  name = 'RefreshTokenFamily1798108686603';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // No auth existed before this migration, so there are no live sessions to keep.
    await queryRunner.query(`DELETE FROM "refresh_tokens"`);
    await queryRunner.query(`ALTER TABLE "refresh_tokens" ADD "family_id" uuid NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD "revoked_reason" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD "race_seen_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`ALTER TABLE "refresh_tokens" ADD "replaced_by_id" uuid`);
    await queryRunner.query(
      `CREATE INDEX "idx_refresh_tokens_family" ON "refresh_tokens"  ("family_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD CONSTRAINT "chk_refresh_tokens_revoked_consistent" CHECK (("revoked_at" IS NULL) = ("revoked_reason" IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD CONSTRAINT "chk_refresh_tokens_revoked_reason" CHECK ("revoked_reason" IN ('rotated', 'logout', 'reuse'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD CONSTRAINT "fk_refresh_tokens_replaced_by" FOREIGN KEY ("replaced_by_id") REFERENCES "refresh_tokens"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" DROP CONSTRAINT "fk_refresh_tokens_replaced_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" DROP CONSTRAINT "chk_refresh_tokens_revoked_reason"`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" DROP CONSTRAINT "chk_refresh_tokens_revoked_consistent"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_refresh_tokens_family"`);
    await queryRunner.query(`ALTER TABLE "refresh_tokens" DROP COLUMN "replaced_by_id"`);
    await queryRunner.query(`ALTER TABLE "refresh_tokens" DROP COLUMN "race_seen_at"`);
    await queryRunner.query(`ALTER TABLE "refresh_tokens" DROP COLUMN "revoked_reason"`);
    await queryRunner.query(`ALTER TABLE "refresh_tokens" DROP COLUMN "family_id"`);
  }
}
