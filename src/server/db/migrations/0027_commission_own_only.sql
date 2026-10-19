-- Commission is only ever earned on the invoices a person worked on (their share of each job).
-- The old "whole department pool" option is gone, so existing pool rules become personal rules.
UPDATE `commission_rules` SET `scope` = 'own' WHERE `scope` <> 'own';
