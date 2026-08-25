<?php 
 include('../connection.php');
 include("admin_header.php");
 ?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link rel="stylesheet" href="calendar.css" />
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>   
<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Customer Report</span> </td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
		<form id="form1" name="form1" method="post" action="customer_print.php" >
          <br/><table width="356" border="0" cellpadding="0" cellspacing="0" bgcolor="#F2FAFD">
            <tr>
              <td height="30" align="left" valign="top"><span class="formtxt">From Date </span></td>
              <td height="30" align="left" valign="top"><span class="formtxt">
                <input name="frodt" type="text" id="frodt" size="15" />
              <script language="JavaScript" type="text/javascript">                                
				new tcal ({                                
				// form name                                
				'formname': 'form1',                                
				// input name                                
				'controlname': 'frodt'
				 });
				</script>
              </span></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="top" class="formtxt">To Date </td>
              <td height="30" align="left" valign="top">
                <input name="todatt" type="text" id="todatt" size="15" />
                <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'todatt'
                                 });
                                 </script>              </td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="top"><input name="button" type="submit" id="cusshow" value="View" />
                <label></label></td>
              </tr>
          </table>
          <br/>
          
            
        </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
<p>&nbsp;</p>
</body>
</html>
