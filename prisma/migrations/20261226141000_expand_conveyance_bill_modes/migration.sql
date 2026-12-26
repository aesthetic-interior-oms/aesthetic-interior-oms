-- Expand ConveyanceBill_mode_check to match all modes supported in web & mobile UI (including LEGUNA, METRO, BOAT).
ALTER TABLE "ConveyanceBill" DROP CONSTRAINT IF EXISTS "ConveyanceBill_mode_check";
ALTER TABLE "ConveyanceBill" ADD CONSTRAINT "ConveyanceBill_mode_check" CHECK (
  "mode" IN (
    'WALKING',
    'RICKSHAW',
    'CNG',
    'LEGUNA',
    'BUS',
    'METRO',
    'TRAIN',
    'RIDE_SHARE',
    'TAXI',
    'CAR',
    'MOTORCYCLE',
    'BOAT',
    'LAUNCH',
    'FERRY',
    'OTHER'
  )
);
