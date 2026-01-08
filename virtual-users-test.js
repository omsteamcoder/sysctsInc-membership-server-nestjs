const axios = require('axios');
const { performance } = require('perf_hooks');

// Your actual users
const REAL_USERS = [
  { email: 'globe@hostupto.com', password: 'eurohost@4488' },
  { email: 'jonyjo787@gmail.com', password: 'password123' }
];

const CONCURRENT_LOGINS = 100;
const TEST_DURATION = 30000; // 30 seconds

const results = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  responseTimes: [],
  statusCodes: {},
  errors: []
};

// Create virtual users by cycling through real users
function getVirtualUser(index) {
  return REAL_USERS[index % REAL_USERS.length];
}

async function loginUser(userIndex) {
  const virtualUser = getVirtualUser(userIndex);
  const startTime = performance.now();
  
  try {
    const response = await axios.post('http://localhost:5000/auth/login', {
      email: virtualUser.email,
      password: virtualUser.password
    }, {
      timeout: 10000,
      headers: { 'Content-Type': 'application/json' }
    });

    const endTime = performance.now();
    const responseTime = endTime - startTime;
    
    results.responseTimes.push(responseTime);
    results.successfulRequests++;
    
    // Track status codes
    const statusCode = response.status;
    results.statusCodes[statusCode] = (results.statusCodes[statusCode] || 0) + 1;
    
    return {
      userIndex,
      success: true,
      responseTime,
      statusCode
    };
  } catch (error) {
    const endTime = performance.now();
    const responseTime = endTime - startTime;
    
    results.failedRequests++;
    
    const statusCode = error.response?.status || 'NETWORK_ERROR';
    results.statusCodes[statusCode] = (results.statusCodes[statusCode] || 0) + 1;
    
    results.errors.push({
      userIndex,
      error: error.message,
      statusCode: error.response?.status,
      responseTime
    });
    
    return {
      userIndex,
      success: false,
      responseTime,
      error: error.message
    };
  }
}

async function runMassiveLoginTest() {
  console.log(`🚀 Testing ${CONCURRENT_LOGINS} concurrent logins with ${REAL_USERS.length} user accounts...\n`);
  console.log('📝 Virtual users will cycle through:');
  REAL_USERS.forEach((user, idx) => {
    console.log(`  ${idx + 1}. ${user.email} (${user.role})`);
  });
  console.log('');
  
  const startTime = performance.now();
  
  // Create all login promises at once (100 concurrent)
  console.log(`⏰ Launching ${CONCURRENT_LOGINS} simultaneous login requests...`);
  const promises = [];
  
  for (let i = 0; i < CONCURRENT_LOGINS; i++) {
    promises.push(loginUser(i));
    results.totalRequests++;
  }
  
  // Wait for all requests to complete
  const individualResults = await Promise.all(promises);
  const endTime = performance.now();
  const totalTestTime = endTime - startTime;
  
  // Calculate statistics
  const successfulResults = individualResults.filter(r => r.success);
  const avgResponseTime = successfulResults.length > 0 
    ? successfulResults.reduce((sum, r) => sum + r.responseTime, 0) / successfulResults.length 
    : 0;
  
  const sortedTimes = [...results.responseTimes].sort((a, b) => a - b);
  const p50 = sortedTimes[Math.floor(sortedTimes.length * 0.50)];
  const p75 = sortedTimes[Math.floor(sortedTimes.length * 0.75)];
  const p90 = sortedTimes[Math.floor(sortedTimes.length * 0.90)];
  const p95 = sortedTimes[Math.floor(sortedTimes.length * 0.95)];
  const p99 = sortedTimes[Math.floor(sortedTimes.length * 0.99)];
  
  console.log('\n📊 MASSIVE LOGIN TEST RESULTS:');
  console.log('='.repeat(50));
  console.log(`Total Concurrent Requests: ${results.totalRequests}`);
  console.log(`Successful Logins: ${results.successfulRequests}`);
  console.log(`Failed Logins: ${results.failedRequests}`);
  console.log(`Success Rate: ${((results.successfulRequests / results.totalRequests) * 100).toFixed(2)}%`);
  console.log(`Total Test Time: ${totalTestTime.toFixed(2)}ms`);
  console.log(`Requests per Second: ${(results.totalRequests / (totalTestTime / 1000)).toFixed(2)}`);
  
  console.log(`\n📈 Response Time Analysis:`);
  console.log(`  Average: ${avgResponseTime.toFixed(2)}ms`);
  console.log(`  Minimum: ${Math.min(...results.responseTimes).toFixed(2)}ms`);
  console.log(`  Maximum: ${Math.max(...results.responseTimes).toFixed(2)}ms`);
  console.log(`  50th Percentile: ${p50?.toFixed(2) || 'N/A'}ms`);
  console.log(`  75th Percentile: ${p75?.toFixed(2) || 'N/A'}ms`);
  console.log(`  90th Percentile: ${p90?.toFixed(2) || 'N/A'}ms`);
  console.log(`  95th Percentile: ${p95?.toFixed(2) || 'N/A'}ms`);
  console.log(`  99th Percentile: ${p99?.toFixed(2) || 'N/A'}ms`);
  
  console.log(`\n🔢 Status Code Distribution:`);
  Object.entries(results.statusCodes).forEach(([code, count]) => {
    console.log(`  ${code}: ${count} requests (${((count / results.totalRequests) * 100).toFixed(1)}%)`);
  });
  
  // Performance analysis
  console.log(`\n💡 PERFORMANCE ANALYSIS:`);
  
  if (avgResponseTime < 50) {
    console.log('  ✅ EXCELLENT: Sub-50ms average response time');
  } else if (avgResponseTime < 100) {
    console.log('  ✅ GOOD: Sub-100ms average response time');
  } else if (avgResponseTime < 200) {
    console.log('  ⚠️  ACCEPTABLE: Response time under 200ms');
  } else {
    console.log('  ❌ POOR: Response time over 200ms - needs optimization');
  }
  
  if (results.successfulRequests === CONCURRENT_LOGINS) {
    console.log('  ✅ PERFECT: 100% success rate for concurrent logins');
  } else if (results.successfulRequests >= CONCURRENT_LOGINS * 0.95) {
    console.log('  ✅ EXCELLENT: Over 95% success rate');
  } else if (results.successfulRequests >= CONCURRENT_LOGINS * 0.90) {
    console.log('  ⚠️  GOOD: Over 90% success rate');
  } else {
    console.log('  ❌ POOR: Success rate below 90%');
  }
  
  // Database connection analysis
  if (results.failedRequests > 0) {
    console.log(`\n🔍 FAILURE ANALYSIS:`);
    const errorTypes = {};
    results.errors.forEach(err => {
      errorTypes[err.error] = (errorTypes[err.error] || 0) + 1;
    });
    
    Object.entries(errorTypes).slice(0, 5).forEach(([error, count]) => {
      console.log(`  ${error}: ${count} times`);
    });
    
    console.log(`\n💡 RECOMMENDATIONS:`);
    if (results.errors.some(e => e.error.includes('ECONNREFUSED') || e.error.includes('timeout'))) {
      console.log('  • Check database connection pool limits');
      console.log('  • Increase DB_POOL_MAX in environment variables');
      console.log('  • Check Redis connection limits');
    }
    
    if (results.errors.some(e => e.statusCode === 401)) {
      console.log('  • Verify user credentials are correct');
    }
  }
  
  // System load analysis
  console.log(`\n🖥️  SYSTEM LOAD ESTIMATE:`);
  const estimatedDbLoad = Math.ceil(CONCURRENT_LOGINS / 20); // Assuming 20 connections per core
  console.log(`  Estimated database load: ${estimatedDbLoad} cores`);
  console.log(`  Concurrent argon2 operations: ${CONCURRENT_LOGINS}`);
  console.log(`  Memory usage estimate: ${Math.ceil(CONCURRENT_LOGINS * 0.5)}MB additional`);
}

// Run the massive test
runMassiveLoginTest().catch(console.error);