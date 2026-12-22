const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({testDir:'.',workers:1,timeout:18e4,reporter:'list',outputDir:'../test-results'});
