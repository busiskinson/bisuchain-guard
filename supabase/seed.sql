-- SAMPLE DATA FOR DEVELOPMENT ONLY. These are NOT real BISU records or policy.
-- Do not run the students section on a production database.

insert into public.item_categories (name, description) values
  ('Bladed or Pointed Objects', 'SAMPLE category - replace with school policy'),
  ('Tobacco and Vaping Products', 'SAMPLE category - replace with school policy'),
  ('Alcoholic Beverages', 'SAMPLE category - replace with school policy'),
  ('Gambling Materials', 'SAMPLE category - replace with school policy'),
  ('Other', 'SAMPLE category - replace with school policy')
on conflict (name) do nothing;

insert into public.students (student_number, full_name, course, year_level, section) values
  ('SAMPLE-0001', 'Sample Student One', 'BS Computer Science (sample)', 1, 'A'),
  ('SAMPLE-0002', 'Sample Student Two', 'BS Education (sample)', 2, 'B'),
  ('SAMPLE-0003', 'Sample Student Three', 'BS Hospitality Management (sample)', 3, 'C')
on conflict (student_number) do nothing;
