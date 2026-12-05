'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const [columns] = await queryInterface.sequelize.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = 'users'
         AND column_name IN ('fingerprint_template', 'fingerprint_enrolled_at', 'fingerprint_quality')`
    );
    const existing = new Set((columns || []).map((row) => row.column_name || row.COLUMN_NAME));

    if (!existing.has('fingerprint_template')) {
      await queryInterface.addColumn('users', 'fingerprint_template', {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
    if (!existing.has('fingerprint_enrolled_at')) {
      await queryInterface.addColumn('users', 'fingerprint_enrolled_at', {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
    if (!existing.has('fingerprint_quality')) {
      await queryInterface.addColumn('users', 'fingerprint_quality', {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('users', 'fingerprint_quality');
    await queryInterface.removeColumn('users', 'fingerprint_enrolled_at');
    await queryInterface.removeColumn('users', 'fingerprint_template');
  },
};
