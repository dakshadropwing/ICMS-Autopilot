


<HTML>
<HEAD>
<META NAME="GENERATOR" Content="Microsoft Visual Studio 6.0">
<link href="css/style.css" rel="stylesheet" type="text/css">
<TITLE>Universal Express</TITLE>
<style type="text/css">
<!--
body {
	margin-left: 0px;
	margin-top: 0px;
	margin-right: 0px;
	margin-bottom: 0px;
	background-image: url(img/bg.jpg);
}
-->
</style>

<script language="javascript">
function check()
{
valid=document.nam;

var str2=valid.txtTrackNumber.value;
	str2=str2.toString();
    if(valid.txtTrackNumber.value=="") 
	{ 
	
	valid.txtTrackNumber.focus();
	 return false;	
	}
    
	}
	</script>

</HEAD>

<BODY onLoad="">
<!-- SriRagavendraThunai! -->
<br>
<br>
<br>
<br>
<br>
<br>
<br>
<br>

<table width="776" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="left" valign="top">
	<form name="nam" method="post" action="user_tracking.php" onSubmit="return check();" >
      <table width="100%" border="0" cellspacing="0" cellpadding="0">
        <tr>
          <td align="left" valign="top"><table align="default" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="270" height="85" align="center" valign="middle" bgcolor="#FFFFFF"><img src="Img/logo.jpg" /></td>
              <td width="391" align="default" bgcolor="#FFFFFF"></td>
              <td width="117" align="center" valign="middle" bgcolor="#FFFFFF"><a href="index.php" class="home">home</a></td>
            </tr>
          </table></td>
        </tr>
        <tr>
          <td height="163" align="left" valign="middle" bgcolor="#FFFFFF"><table border=0 cellpadding="0" cellspacing="0" align=center width=283>
            <tr>
              <td height="26" colspan=2 align=left><font color=black size=2 face=arial class="content"><b>Enter your tracking number</b></font></td>
            </tr>
            <tr>
              <td width="226" height="44" align=left>
			  <input name="txtTrackNumber" id="txtTrackNumber" style="WIDTH: 177px; HEIGHT: 22px" size=22 maxlength = 12>                </td>
              <td width="218" align=left>
                <input name="sub" type="submit" id="sub" style="WIDTH: 40px; HEIGHT: 24px" value="Go" size=30 ></td>
            </tr>
            <tr>
              <td height="44" align=left class="txt"><strong class="txt">Enter any combination of   tracking numbers,Each no seperated by comma's.</strong></td>
              <td align=left></td>
            </tr>
          </table></td>
        </tr>
        <tr>
          <td align="left" valign="top"><table width="778" height="66" border="0" cellpadding="0" cellspacing="0">
            <tr>
              
              <td background="img/footerbg.jpg"><table width="100%" height="66" border="0" cellpadding="0" cellspacing="0">
                  <tr>
                    <td valign="bottom" class="menu"><div align="center"><a href="index.php" class="menu">Home</a><span style="padding:0 8px 0 8px;">l</span><a href="aboutus.php" class="menu">About Us</a><span style="padding:0 8px 0 8px;">l</span><a href="Shipment_Details.php" class="menu">Tracking</a><span style="padding:0 8px 0 8px;">l</span><a href="services.php" class="menu">Our Services</a><span style="padding:0 8px 0 8px;">l</span><a href="network.php" class="menu">Network</a><span style="padding:0 8px 0 8px;">l</span><a href="contact.php" class="menu">Contact Us</a></div></td>
                  </tr>
                  <tr>
                    <td class="menu1"><div align="center">Copyright &copy; Uniex 2007 All Rights Reserved.  Powered By<a href="http://www.balajiglobalsolutions.com/" target="_blank" class="menu1"> SriBalajiGobalSolution</a></div></td>
                  </tr>
              </table></td>
            </tr>
          </table></td>
        </tr>
      </table>
        </form>
    </td>
  </tr>
</table>




</BODY>
</HTML>