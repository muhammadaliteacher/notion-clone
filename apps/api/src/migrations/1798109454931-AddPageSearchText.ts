import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPageSearchText1798109454931 implements MigrationInterface {
  name = 'AddPageSearchText1798109454931';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pages" ADD "search_text" text NOT NULL DEFAULT ''`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pages" DROP COLUMN "search_text"`);
  }
}
