<?php session_start();
 require_once "includes/config.php"; 
 $query = $con->query("select * from `settings` where entry_id = 1");
  $res_settings = $query->fetch(PDO::FETCH_OBJ);
 ?>
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title><?php echo $res_settings->title; ?> - Admin Login</title>

	<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="apple-mobile-web-app-capable" content="yes"> 
     <link rel="icon" href="../<?php echo $res_settings->fav_icon; ?>" type="image/x-icon">
	<link href="./css/bootstrap.min.css" rel="stylesheet" type="text/css" />
	<link href="./css/bootstrap-responsive.min.css" rel="stylesheet" type="text/css" />
	
	<link href="./css/font-awesome.min.css" rel="stylesheet">
    <link href="http://fonts.googleapis.com/css?family=Open+Sans:400italic,600italic,400,600" rel="stylesheet">
    
    <link href="./css/ui-lightness/jquery-ui-1.10.0.custom.min.css" rel="stylesheet">    
    
    <link href="./css/base-admin-3.css" rel="stylesheet">
    <link href="./css/base-admin-3-responsive.css" rel="stylesheet">
	
    <link href="./css/pages/signin.css" rel="stylesheet" type="text/css">

    <link href="./css/custom.css" rel="stylesheet">

</head>

<body>
	


<?php
	   if($_GET['err'] == 'log') {
	      echo "<br /><br /><h4 align='center' style='color:#FF0000;'>Invalid Login Details</h4>";
	   }
	    if($_GET['err'] == 'pwd') {
	      echo "<br /><br /><h4 align='center' style='color:#FF0000;'>Invalid Login Details</h4>";
	   }
	   if($_GET['err'] == 'timeout') {
	      echo "<br /><br /><h4 align='center' style='color:#FF0000;'>Session Time Out.To Login Again Type your user name and password to Login</h4>";
	   }
	    if($_GET['err'] == 'lout') {
	      echo "<br /><br /><h4 align='center' style='color:#FF0000;'>You Have Successfully Logged Out.</h4>";
	   }
	   if($_GET['err'] == 'location') {
	      echo "<br /><br /><h4 align='center' style='color:#FF0000;'>You Are Not authorized To Login From This Computer.</h4>";
	   }
	?>

<div class="account-container stacked">
	
	<div class="content clearfix">
		<div align="center"><img style="background:#157ed2;" src="img/<?php echo $res_settings->logo; ?>" Class="img-responsive" ></div>
		<form action="checklog.php" method="post"  id="form" class="sudhi">
		
			
			
			<div class="login-fields">
				<br />
				<p>Sign in using your admin account:</p>
				<br />
				<div class="field">
					<label for="username">Username:</label>
					<input type="text" id="username" name="username" value="" placeholder="Username" class="form-control input-lg username-field"  />
				</div> <!-- /field -->
				
				<div class="field">
					<label for="password">Password:</label>
					<input type="password" id="password" name="password" value="" placeholder="Password" class="form-control input-lg password-field"/>
				</div> <!-- /password -->
				
			</div> <!-- /login-fields -->
			
			<div class="login-actions">
				
				<!-- <span class="login-checkbox">
					<label ><a href="forgot-password.php">Forgot Password ?</a></label>
				</span> -->
									
				<button class="login-action btn btn-primary">Sign In</button>
				
			</div> <!-- .actions -->
			
			
			
		</form>
		
	</div> <!-- /content -->
	
</div> <!-- /account-container -->


<!-- Text Under Box -->
<div class="login-extra">
	 
</div> <!-- /login-extra -->



<!-- Le javascript
================================================== -->
<!-- Placed at the end of the document so the pages load faster -->
<script src="./js/libs/jquery-1.9.1.min.js"></script>
<script src="./js/libs/jquery-ui-1.10.0.custom.min.js"></script>
<script src="./js/libs/bootstrap.min.js"></script>

<script src="./js/Application.js"></script>

<script src="./js/demo/signin.js"></script>

</body>
</html>
<link rel="stylesheet" href="validator/css/sudhi.css" />
		<script src="validator/js/jquery-1.9.1.min.js"></script>
		<script src="validator/js/jquery.validate.min.js"></script>
        
        
<!-- validation init -->
		<script type="text/javascript">
			$(function()
			{
						
				$("#form").validate(
				{
					// Rules for form validation
					rules:
					{
						username:
						{
							required: true
						},
						password:
						{
							required: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						username:
						{
							required: 'Please enter your user name',
						},
						
						password:
						{
							required: 'Please enter your password'
						}
					},					
					
					// Do not change code below
					errorPlacement: function(error, element)
					{
						error.appendTo(element.parent());
					}
				});
			});			
		</script>
		<!--/ validation init -->