<?php session_start();
 include "includes/config.php"; 
  $sql_settings = "select * from `settings` where `entry_id` = 1";
  $result_settings = $con->query($sql_settings);
  $res_settings = $result_settings->fetch(PDO::FETCH_OBJ);
 ?>
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title><?php echo $res_settings->title; ?> - Forgot Password</title>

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
	   if($_GET['msg'] == 'err') {
	      echo "<br /><br /><h4 align='center' style='color:#FF0000;'>Invalid Email ID</h4>";
	   }
	    if($_GET['msg'] == 'success') {
	      echo "<br /><br /><h4 align='center' style='color:#060;'>Password has reset and sent, Please check your Email and Mobile</h4>";
	   }
	   
	?>

<div class="account-container stacked">
	
	<div class="content clearfix">
		<div align="center"><img style="background:#157ed2;" src="img/<?php echo $res_settings->logo; ?>" Class="img-responsive" ></div>
		<form  method="post"  id="form" class="sudhi">
		
			
			
			<div class="login-fields">
				<br />
				<p>Forgot Password ?:</p>
				<br />
				<div class="field">
					<label for="username">Email:</label>
					<input type="text" id="username" name="email" value="" placeholder="Email" class="form-control input-lg username-field"  />
				</div> <!-- /field -->
				
				 <!-- /password -->
				
			</div> <!-- /login-fields -->
			
			<div class="login-actions">
				
				<span class="login-checkbox">
					<label ><a href="login.php">Click Here To Login</a></label>
				</span>
									
				<button class="login-action btn btn-primary">Submit</button>
				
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

<?php
require_once "includes/sms.php";
if(isset($_POST['email']))
{
 $email = addslashes($_POST['email']);
 $sql = "select `fpemail` from `settings` where `fpemail` = '$email'";
 $result = mysql_query($sql);
 if(mysql_num_rows($result) == 1)
 {
	 $res = mysql_fetch_object($result);
	 $code = generatePassword();
	 $password = md5($code);
	 
	 $sqlup = "update `admin` set `password` = '$password' where `entry_id` = 1";
	 $resultup = mysql_query($sqlup);
	 if($resultup)
	 {
		 
		 $msg = "Hi Admin,
You have reset your password successfully

Login Details :
User name : admin
Password : $code";
send_sms($res_settings->phone,$msg); 



		   $subject = "Password Reset  - $res_settings->title";
$message = "Hi Admin<br />
You have reset your password successfully <br /><br /> 
<h3>Login Details</h3> <br />
User Name : admin <br />
Password : $code <br /><br /><br />
Regards<br />
$res_settings->title";

require_once '../mandrill-api-php/src/Mandrill.php'; //Not required with Composer
$mandrill = new Mandrill($res_settings->mandrillapp);

try {                         
    $mandrill = new Mandrill($res_settings->mandrillapp);
    $message = array(
        'html' => $message,
        'text' => '',
        'subject' => $subject,
        'from_email' => $res_settings->femail,
        'from_name' => $res_settings->title,
        'to' => array(
            array(
                'email' => $res_settings->fpemail,
                'name' => 'admin',
                'type' => 'to'
            )
        ),
        'headers' => array('Reply-To' => $res_settings->femail),
        'important' => false,
        'track_opens' => null,
        'track_clicks' => null,
        'auto_text' => null,
        'auto_html' => null,
        'inline_css' => null,
        'url_strip_qs' => null,
        'preserve_recipients' => null,
        'view_content_link' => null,
        'bcc_address' => '',
        'tracking_domain' => null,
        'signing_domain' => null,
        'return_path_domain' => null,
        'merge' => true,
        'merge_language' => 'mailchimp',
       
    );
    $async = false;
    $ip_pool = 'Main Pool';
    $send_at = '';
    $result = $mandrill->messages->send($message, $async, $ip_pool, $send_at);
  		
				
	} catch(Mandrill_Error $e) {
    // Mandrill errors are thrown as exceptions
    echo 'A mandrill error occurred: ' . get_class($e) . ' - ' . $e->getMessage();
    // A mandrill error occurred: Mandrill_Unknown_Subaccount - No subaccount exists with the id 'customer-123'
    throw $e;
}
		
				
echo "<script>document.location.href='forgot-password.php?msg=success'</script>"; 
	 }
	 
 } else {
	echo "<script>document.location.href='forgot-password.php?msg=err'</script>"; 
 }
}
?>

<?php
  function generatePassword($length=10,$level=2){

   list($usec, $sec) = explode(' ', microtime());
   srand((float) $sec + ((float) $usec * 100000));

   $validchars[1] = "0123456789abcdfghjkmnpqrstvwxyz";
   $validchars[2] = "0123456789abcdfghjkmnpqrstvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
   $validchars[3] = "0123456789_!@#$%&*()-=+/abcdfghjkmnpqrstvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_!@#$%&*()-=+/";

   $password  = "";
   $counter   = 0;

   while ($counter < $length) {
     $actChar = substr($validchars[$level], rand(0, strlen($validchars[$level])-1), 1);

     // All character must be different
     if (!strstr($password, $actChar)) {
        $password .= $actChar;
        $counter++;
     }

   }

   return $password;

}
?>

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
						email:
						{
							required: true,
							email: true
						},
						password:
						{
							required: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						email:
						{
							required: 'Please enter your email',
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