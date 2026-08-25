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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Master Report</span> </td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
		<form id="form1" name="form1" method="post" action="master_print.php" >
          <br/><table width="356" border="0" cellpadding="0" cellspacing="0" bgcolor="#F2FAFD">
            <tr>
              <td height="30" align="left" valign="top"><span class="formtxt">Airway Bill No</span></td>
              <td height="30" align="left" valign="top"><span class="formtxt">
                <input name="awbno" type="text" id="awbno" size="15" />
              </span></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="top"><span class="formtxt">From Date </span></td>
              <td height="30" align="left" valign="top"><span class="formtxt">
                <input name="fromdat" type="text" id="fromdat" size="15" />
              <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'fromdat'
                                 });
                                 </script>
              </span></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="top"><span class="formtxt">To Date </span></td>
              <td height="30" align="left" valign="top"><span class="formtxt">
                <input name="todat" type="text" id="todat" size="15" />
                <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'todat'
                                 });
                                 </script>
              </span></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="top">
              <input name="showdet" type="submit" id="showdet" value="View" />
              <label>
             
              </label>              </td>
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
</body>
</html>
